import { endTrace, recordRoundTrip, startTrace } from '@/lib/perf-monitor';
import { invalidatePrefix } from '@/lib/query-cache';
import { fail, ok, ServiceResult } from '@/lib/service-result';
import { supabase } from '@/lib/supabase';

import {
  BILLING_CACHE_PREFIX,
  buildOwnerBillingSnapshot,
  buildPaymentAllocationMap,
  extractPaymentProofStoragePath,
} from './billing.mappers';
import type {
  AllocateEbBillParams,
  CancelUnpaidChargeParams,
  ConfirmMonthlyPaymentParams,
  ConfirmMonthlyPaymentResult,
  GenerateMonthlyBillsParams,
  GenerateMonthlyBillsResult,
  GetOwnerBillingParams,
  OwnerBillingSnapshot,
  PropertyChargeRow,
  PropertyChargesPageParams,
  PropertyChargesPageResult,
  RawOwnerBillingRpcResponse,
  RecordPartialPaymentParams,
  RecordPartialPaymentResult,
  RejectPaymentReportParams,
  ReverseChargePaymentsParams,
  ToggleWmBillingParams,
  UpdateResidentRentParams,
} from './billing.types';

/**
 * Fetches owner billing state for a property and month via the single-roundtrip
 * `get_owner_billing_summary` RPC.
 */
export async function getOwnerBilling(
  params: GetOwnerBillingParams
): Promise<ServiceResult<OwnerBillingSnapshot>> {
  const { selectedPropertyId, selectedPropertyName, monthIsoStart } = params;
  const traceLabel = `billing:owner:${selectedPropertyId || 'auto'}:${monthIsoStart.slice(0, 7)}`;
  startTrace(traceLabel);

  try {
    const activePropId = selectedPropertyId || null;
    const activePropName = selectedPropertyName || null;

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      'get_owner_billing_summary',
      {
        p_property_id: activePropId,
        p_billing_month: monthIsoStart,
      }
    );
    recordRoundTrip(traceLabel, 1);

    if (rpcError) throw rpcError;

    const payload = rpcData as RawOwnerBillingRpcResponse | null;
    if (!payload || payload.success === false) {
      throw new Error(
        payload?.error || 'Could not load billing information.'
      );
    }

    if (!payload.property?.id) {
      return ok({
        propertyId: null,
        propertyName: activePropName || 'My PG',
        rentBills: [],
        ebBills: [],
        allResidents: [],
        availableRooms: [],
      });
    }

    const resolvedPropertyId = payload.property.id;
    const resolvedPropertyName =
      activePropName || payload.property.name || 'My PG';
    const paymentMap = buildPaymentAllocationMap(payload.payment_allocations);
    const snapshot = buildOwnerBillingSnapshot({
      propertyId: resolvedPropertyId,
      propertyName: resolvedPropertyName,
      residents: payload.residents ?? [],
      optIns: payload.opt_ins ?? [],
      wmPendingRequests: payload.wm_pending_requests ?? [],
      charges: payload.charges ?? [],
      reports: payload.reports ?? [],
      paymentMap,
    });

    return ok(snapshot);
  } catch (err) {
    return fail(err, 'Could not load billing information.');
  } finally {
    endTrace(traceLabel);
  }
}

/**
 * Generates or updates monthly rent bills (strictly online RPC).
 */
export async function generateMonthlyBills(
  params: GenerateMonthlyBillsParams
): Promise<ServiceResult<GenerateMonthlyBillsResult>> {
  const traceLabel = `billing:rpc:generate_monthly_bills:${params.propertyId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc('generate_monthly_bills', {
      p_property_id: params.propertyId,
      p_billing_month: params.monthIsoStart,
      p_default_rent_paise: params.rentPaise,
    });
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Failed to generate bills.');
    }

    await invalidatePrefix(BILLING_CACHE_PREFIX);
    return ok({
      created_count: data.created_count || 0,
      updated_count: data.updated_count || 0,
      skipped_count: data.skipped_count || 0,
    });
  } catch (err) {
    return fail(err, 'Could not generate rent bills.');
  } finally {
    endTrace(traceLabel);
  }
}

/**
 * Updates monthly rent for a single resident (strictly online RPC).
 */
export async function updateResidentRent(
  params: UpdateResidentRentParams
): Promise<ServiceResult<null>> {
  const traceLabel = `billing:rpc:update_resident_rent:${params.residentId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc('update_resident_rent', {
      p_property_id: params.propertyId,
      p_resident_id: params.residentId,
      p_rent_paise: params.rentPaise,
      p_billing_month: params.monthIsoStart,
    });
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Failed to update rent.');
    }

    await invalidatePrefix(BILLING_CACHE_PREFIX);
    return ok(null);
  } catch (err) {
    return fail(err, 'Could not update rent amount.');
  } finally {
    endTrace(traceLabel);
  }
}

/**
 * Splits and allocates a room electricity bill across occupants (strictly online RPC).
 */
export async function allocateEbBill(
  params: AllocateEbBillParams
): Promise<ServiceResult<null>> {
  const traceLabel = `billing:rpc:allocate_eb_bill:${params.propertyId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc('allocate_eb_bill', {
      p_property_id: params.propertyId,
      p_room_number: params.roomNumber,
      p_period_start: params.monthIsoStart,
      p_period_end: params.monthIsoEnd,
      p_due_date: params.dueIsoDate,
      p_total_amount_paise: params.totalPaise,
      p_resident_ids: params.residentIds,
      p_notes: params.notes,
    });
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Failed to allocate EB bill.');
    }

    await invalidatePrefix(BILLING_CACHE_PREFIX);
    return ok(null);
  } catch (err) {
    return fail(err, 'Could not split EB bill.');
  } finally {
    endTrace(traceLabel);
  }
}

/**
 * Toggles a resident's washing machine billing opt-in (strictly online RPC).
 */
export async function toggleResidentWmBilling(
  params: ToggleWmBillingParams
): Promise<ServiceResult<null>> {
  const traceLabel = `billing:rpc:toggle_resident_wm_billing:${params.residentId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc('toggle_resident_wm_billing', {
      p_property_id: params.propertyId,
      p_resident_id: params.residentId,
      p_is_enabled: params.isEnabled,
      p_billing_month: params.monthIsoStart,
    });
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Failed to toggle washing machine.');
    }

    await invalidatePrefix(BILLING_CACHE_PREFIX);
    return ok(null);
  } catch (err) {
    return fail(err, 'Could not update washing machine setting.');
  } finally {
    endTrace(traceLabel);
  }
}

/**
 * Confirms a monthly payment (cash or student-submitted UPI proof) strictly online.
 */
export async function confirmMonthlyPayment(
  params: ConfirmMonthlyPaymentParams
): Promise<ServiceResult<ConfirmMonthlyPaymentResult>> {
  const traceLabel = `billing:rpc:confirm_monthly_payment:${params.chargeId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc('confirm_monthly_payment', {
      p_charge_id: params.chargeId,
      p_report_id: params.reportId || undefined,
      p_method: params.method || 'upi',
      p_notes: params.reportId
        ? 'Payment confirmed via student app proof'
        : 'Payment received directly in person (Cash)',
    });
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Failed to confirm payment.');
    }

    await invalidatePrefix(BILLING_CACHE_PREFIX);
    return ok({ receipt_number: data.receipt_number });
  } catch (err) {
    return fail(err, 'Could not confirm payment.');
  } finally {
    endTrace(traceLabel);
  }
}

/**
 * Records a full, partial, or advance payment against a monthly charge.
 */
export async function recordPartialPayment(
  params: RecordPartialPaymentParams
): Promise<ServiceResult<RecordPartialPaymentResult>> {
  const traceLabel = `billing:rpc:record_partial_payment:${params.chargeId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc('record_partial_payment', {
      p_charge_id: params.chargeId,
      p_amount_paise: Math.round(params.amountPaise),
      p_method: params.method || 'cash',
      p_notes: params.notes || undefined,
      p_report_id: params.reportId || undefined,
    });
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Failed to record payment.');
    }

    await invalidatePrefix(BILLING_CACHE_PREFIX);
    return ok({
      receipt_number: data.receipt_number,
      allocated_paise: Number(data.allocated_paise ?? params.amountPaise),
      unallocated_paise: Number(data.unallocated_paise ?? 0),
      total_paid_paise: Number(data.total_paid_paise ?? params.amountPaise),
      remaining_paise: Number(data.remaining_paise ?? 0),
      is_fully_settled: Boolean(data.is_fully_settled),
    });
  } catch (err) {
    return fail(err, 'Could not record payment.');
  } finally {
    endTrace(traceLabel);
  }
}

/**
 * Rejects a student payment report with an owner reason (strictly online RPC)
 * and best-effort deletes the rejected screenshot from `payment-proofs` storage.
 */
export async function rejectStudentPaymentReport(
  params: RejectPaymentReportParams
): Promise<ServiceResult<null>> {
  const traceLabel = `billing:rpc:reject_student_payment_report:${params.reportId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc(
      'reject_student_payment_report',
      {
        p_report_id: params.reportId,
        p_rejection_reason: params.rejectionReason,
      }
    );
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Failed to reject payment proof.');
    }

    const storagePath = extractPaymentProofStoragePath(
      (typeof data.screenshot_url === 'string' ? data.screenshot_url : null) ??
        params.screenshotUrl
    );
    if (storagePath && supabase.storage?.from) {
      try {
        await supabase.storage.from('payment-proofs').remove([storagePath]);
      } catch {
        // Non-fatal: report rejection already succeeded
      }
    }

    await invalidatePrefix(BILLING_CACHE_PREFIX);
    return ok(null);
  } catch (err) {
    return fail(err, 'Could not reject payment report.');
  } finally {
    endTrace(traceLabel);
  }
}

export async function reverseChargePayments(
  params: ReverseChargePaymentsParams
): Promise<ServiceResult<{ message: string }>> {
  const traceLabel = `billing:reverse:${params.chargeId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc('reverse_charge_payments', {
      p_charge_id: params.chargeId,
      p_reason: params.reason.trim(),
    });
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Could not reverse payment.');
    }

    await Promise.all([
      invalidatePrefix(BILLING_CACHE_PREFIX),
      invalidatePrefix('dashboard:'),
      invalidatePrefix('residents:'),
    ]);
    return ok({ message: data.message || 'Payment reversed.' });
  } catch (err) {
    return fail(err, 'Could not reverse payment.');
  } finally {
    endTrace(traceLabel);
  }
}

export async function cancelUnpaidCharge(
  params: CancelUnpaidChargeParams
): Promise<ServiceResult<{ message: string }>> {
  const traceLabel = `billing:cancel:${params.chargeId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc('cancel_unpaid_charge', {
      p_charge_id: params.chargeId,
      p_reason: params.reason.trim(),
    });
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Could not cancel bill.');
    }

    await Promise.all([
      invalidatePrefix(BILLING_CACHE_PREFIX),
      invalidatePrefix('dashboard:'),
      invalidatePrefix('residents:'),
    ]);
    return ok({ message: data.message || 'Unpaid bill cancelled.' });
  } catch (err) {
    return fail(err, 'Could not cancel bill.');
  } finally {
    endTrace(traceLabel);
  }
}

const DEFAULT_CHARGES_PAGE_SIZE = 50;
const MAX_CHARGES_PAGE_SIZE = 100;

/**
 * Paginated property charges fetcher using PostgREST `.range()` for high-volume billing periods.
 */
export async function fetchPropertyChargesPage(
  params: PropertyChargesPageParams
): Promise<ServiceResult<PropertyChargesPageResult>> {
  const limit = Math.min(
    MAX_CHARGES_PAGE_SIZE,
    Math.max(1, params.limit ?? DEFAULT_CHARGES_PAGE_SIZE)
  );
  const offset = Math.max(0, params.offset ?? 0);
  const from = offset;
  const to = offset + limit - 1;

  try {
    let query = supabase
      .from('charges')
      .select(
        'id, resident_id, category, description, amount_paise, status, billing_month, due_date, created_at',
        { count: 'exact' }
      )
      .eq('property_id', params.propertyId);

    if (params.billingMonth) {
      query = query.eq('billing_month', params.billingMonth);
    }

    const { data, error, count } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      return fail(error, 'Could not load property charges.');
    }

    const items = (data as PropertyChargeRow[]) ?? [];
    const total = count ?? offset + items.length;
    const nextOffset = offset + items.length;
    return ok({
      items,
      total,
      hasMore: nextOffset < total,
      nextOffset,
    });
  } catch (err) {
    return fail(err, 'Could not load property charges.');
  }
}
