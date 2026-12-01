import { uploadStorageWithRetry } from '@/lib/image-upload';
import { endTrace, recordRoundTrip, startTrace } from '@/lib/perf-monitor';
import { invalidatePrefix } from '@/lib/query-cache';
import { fail, normalizeAppError, ok, ServiceResult } from '@/lib/service-result';
import { decodeBase64ToBytes, supabase } from '@/lib/supabase';

import {
  BILLING_CACHE_PREFIX,
  buildPaymentAllocationMap,
  buildStudentBillingSnapshot,
  extractPaymentProofStoragePath,
  readLocalPropertyUpiMeta,
} from './billing.mappers';
import type {
  PreResolvedStudentContext,
  RawStudentBillingRpcResponse,
  StudentBillingSnapshot,
  SubmitStudentPaymentProofParams,
  WithdrawStudentPaymentProofParams,
} from './billing.types';

/**
 * Fetches student billing snapshot (current & past charges, payment reports, receipts)
 * via the single-roundtrip `get_student_billing_summary` RPC.
 */
export async function getStudentBilling(
  userId: string,
  options?: {
    residentContext?: PreResolvedStudentContext | null;
  }
): Promise<ServiceResult<StudentBillingSnapshot>> {
  const traceLabel = `billing:student:${userId}`;
  startTrace(traceLabel);

  try {
    const { data: rpcData, error: rpcError } = await supabase.rpc(
      'get_student_billing_summary',
      {
        p_resident_id: options?.residentContext?.residentId ?? null,
      }
    );
    recordRoundTrip(traceLabel, 1);

    if (rpcError) throw rpcError;

    const payload = rpcData as RawStudentBillingRpcResponse | null;
    if (!payload || payload.success === false) {
      throw new Error(
        payload?.error || 'Could not load your billing details.'
      );
    }

    if (!payload.resident?.id) {
      return ok({
        residentId: null,
        residentName: 'Resident',
        roomNumber: '',
        propertyName: 'My PG',
        ownerUpiId: null,
        ownerUpiPayeeName: null,
        currentRentBill: null,
        currentEbBill: null,
        unpaidBills: [],
        pastBills: [],
      });
    }

    const res = payload.resident;
    const propId =
      res.property_id || options?.residentContext?.propertyId || null;
    const upiMeta = await readLocalPropertyUpiMeta(propId, {
      ownerUpiId:
        res.owner_upi_id?.trim() ||
        options?.residentContext?.ownerUpiId?.trim() ||
        null,
      ownerUpiPayeeName:
        res.owner_upi_payee_name?.trim() ||
        options?.residentContext?.ownerUpiPayeeName?.trim() ||
        null,
    });

    const snapshot = buildStudentBillingSnapshot({
      residentId: res.id,
      residentName:
        res.full_name || options?.residentContext?.residentName || 'Resident',
      roomNumber:
        res.room_number || options?.residentContext?.roomNumber || '',
      propertyName:
        res.property_name ||
        options?.residentContext?.propertyName ||
        'My PG',
      ownerUpiId: upiMeta.ownerUpiId,
      ownerUpiPayeeName: upiMeta.ownerUpiPayeeName,
      charges: payload.charges ?? [],
      reports: payload.reports ?? [],
      paymentMap: buildPaymentAllocationMap(payload.payment_allocations),
    });

    return ok(snapshot);
  } catch (err) {
    return fail(err, 'Could not load your billing details.');
  } finally {
    endTrace(traceLabel);
  }
}

const inFlightPaymentProofs = new Map<string, Promise<ServiceResult<null>>>();

/**
 * Uploads optional payment screenshot to `payment-proofs` storage bucket and
 * submits the payment proof via RPC (strictly online). Coalesces concurrent
 * double-tap submissions for the same resident + chargeId.
 */
export async function submitStudentPaymentProof(
  params: SubmitStudentPaymentProofParams
): Promise<ServiceResult<null>> {
  const flightKey = `${params.residentId}:${params.chargeId}`;
  const existingFlight = inFlightPaymentProofs.get(flightKey);
  if (existingFlight) {
    return existingFlight;
  }

  const run = (async (): Promise<ServiceResult<null>> => {
    const traceLabel = `billing:rpc:submit_student_payment_proof:${params.chargeId}`;
    startTrace(traceLabel);
    try {
      let uploadedScreenshotPath: string | null = null;

      if (params.screenshot?.base64) {
        try {
          const fileExt =
            params.screenshot.uri.split('.').pop()?.toLowerCase() || 'jpg';
          const fileName = `${params.residentId}/${Date.now()}_${params.chargeId}.${fileExt}`;
          const bytes = decodeBase64ToBytes(params.screenshot.base64);

          const { error: uploadErr } = await uploadStorageWithRetry({
            bucket: 'payment-proofs',
            path: fileName,
            bytes,
            fileUri: params.screenshot.uri,
            contentType: `image/${fileExt === 'png' ? 'png' : 'jpeg'}`,
            upsert: true,
            maxAttempts: 2,
          });
          recordRoundTrip(traceLabel, 1);

          if (uploadErr) {
            throw new Error(`Storage upload failed: ${uploadErr.message}`);
          }

          uploadedScreenshotPath = fileName;
        } catch (uploadException) {
          const appErr = normalizeAppError(
            uploadException,
            'Failed to upload payment screenshot. Please try again.'
          );
          throw new Error(appErr.message);
        }
      } else if (params.screenshot && !params.screenshot.base64) {
        throw new Error(
          'Image data could not be processed. Please select the screenshot again.'
        );
      }

      const rpcPayload: Record<string, unknown> = {
        p_charge_id: params.chargeId,
        p_claimed_method: params.paymentMethod,
        p_screenshot_url: uploadedScreenshotPath || undefined,
        p_reference_number: params.referenceNumber?.trim() || undefined,
        p_notes: params.notes?.trim() || undefined,
      };

      const { data, error } = await supabase.rpc(
        'submit_student_payment_proof',
        rpcPayload
      );
      recordRoundTrip(traceLabel, 1);

      if (error) throw error;
      if (!data?.success) {
        throw new Error(data?.error || 'Failed to submit payment proof.');
      }

      await Promise.all([
        invalidatePrefix(BILLING_CACHE_PREFIX),
        invalidatePrefix('dashboard:student:'),
      ]);
      return ok(null);
    } catch (err) {
      return fail(err, 'Could not send payment report.');
    } finally {
      endTrace(traceLabel);
    }
  })();

  inFlightPaymentProofs.set(flightKey, run);
  try {
    return await run;
  } finally {
    inFlightPaymentProofs.delete(flightKey);
  }
}

/**
 * Lets a resident withdraw their own pending payment proof before owner approval
 * and best-effort deletes the uploaded screenshot from `payment-proofs` storage.
 */
export async function withdrawStudentPaymentProof(
  params: WithdrawStudentPaymentProofParams
): Promise<ServiceResult<{ message: string }>> {
  const traceLabel = `billing:rpc:withdraw_student_payment_proof:${params.reportId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc(
      'withdraw_student_payment_proof',
      {
        p_report_id: params.reportId,
      }
    );
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Could not withdraw payment proof.');
    }

    const storagePath = extractPaymentProofStoragePath(
      (typeof data.screenshot_url === 'string' ? data.screenshot_url : null) ??
        params.screenshotUrl
    );
    if (storagePath && supabase.storage?.from) {
      try {
        await supabase.storage.from('payment-proofs').remove([storagePath]);
      } catch {
        // Non-fatal: proof withdrawal already succeeded
      }
    }

    await Promise.all([
      invalidatePrefix(BILLING_CACHE_PREFIX),
      invalidatePrefix('dashboard:student:'),
    ]);
    return ok({ message: data.message || 'Payment proof withdrawn.' });
  } catch (err) {
    return fail(err, 'Could not withdraw payment proof.');
  } finally {
    endTrace(traceLabel);
  }
}
