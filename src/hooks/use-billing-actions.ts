import { useCallback } from 'react';
import { Alert } from 'react-native';

import {
  useAllocateEbBillMutation,
  useCancelUnpaidChargeMutation,
  useConfirmMonthlyPaymentMutation,
  useGenerateMonthlyBillsMutation,
  useRecordPartialPaymentMutation,
  useRejectPaymentReportMutation,
  useReverseChargePaymentsMutation,
  useToggleWmBillingMutation,
  useUpdateResidentRentMutation,
} from '@/hooks/use-owner-billing';
import { formatPaiseToRupees } from '@/lib/billing-utils';
import type { ReverseBillTarget } from '@/components/billing/ReverseBillModal';
import type {
  PaymentMethod,
  ResidentRentBillItem,
  RoomResidentInfo,
} from '@/services/billing.service';

export interface UseBillingActionsParams {
  propertyId: string | null;
  monthLabel: string;
  monthIsoStart: string;
  monthIsoEnd: string;
  dueIsoDate: string;
  allResidents: RoomResidentInfo[];
  missingRentResidents: ResidentRentBillItem[];
  unpaidExistingRentCount: number;
  showToast: (message: string) => void;
}

/**
 * Encapsulates all owner billing mutations (generate rent, edit rent, split EB,
 * toggle WM, confirm/partial/reject/reverse/cancel payments) with consistent
 * validation, Alert error handling, and toast notifications.
 */
export function useBillingActions({
  propertyId,
  monthLabel,
  monthIsoStart,
  monthIsoEnd,
  dueIsoDate,
  allResidents,
  missingRentResidents,
  unpaidExistingRentCount,
  showToast,
}: UseBillingActionsParams) {
  const generateBillsMutation = useGenerateMonthlyBillsMutation();
  const updateRentMutation = useUpdateResidentRentMutation();
  const allocateEbMutation = useAllocateEbBillMutation();
  const reversePaymentsMutation = useReverseChargePaymentsMutation();
  const cancelChargeMutation = useCancelUnpaidChargeMutation();
  const toggleWmMutation = useToggleWmBillingMutation();
  const confirmPaymentMutation = useConfirmMonthlyPaymentMutation();
  const recordPartialMutation = useRecordPartialPaymentMutation();
  const rejectPaymentMutation = useRejectPaymentReportMutation();

  const submitGenerateRent = useCallback(
    async (params: {
      rentInputRupees: string;
      onlyFillMissingRent: boolean;
    }): Promise<boolean> => {
      if (!propertyId || generateBillsMutation.isPending) return false;
      const parsedRupees = parseFloat(params.rentInputRupees.trim());
      if (isNaN(parsedRupees) || parsedRupees <= 0) {
        Alert.alert('Invalid Amount', 'Please enter a valid rent amount in Rupees.');
        return false;
      }

      const rentPaise = Math.round(parsedRupees * 100);
      try {
        if (params.onlyFillMissingRent && unpaidExistingRentCount > 0) {
          if (missingRentResidents.length === 0) return true;
          const hasNotGenerated = missingRentResidents.some(
            (r) => r.status === 'not_generated'
          );
          for (const res of missingRentResidents) {
            await updateRentMutation.mutateAsync({
              propertyId,
              residentId: res.resident_id,
              rentPaise,
              monthIsoStart,
            });
          }
          if (hasNotGenerated) {
            await generateBillsMutation.mutateAsync({
              propertyId,
              monthIsoStart,
              rentPaise: null,
            });
          }
          showToast(
            `Generated rent (₹${parsedRupees.toLocaleString('en-IN')}) for ${
              missingRentResidents.length
            } resident${missingRentResidents.length > 1 ? 's' : ''}. Existing custom rents preserved.`
          );
          return true;
        }

        const data = await generateBillsMutation.mutateAsync({
          propertyId,
          monthIsoStart,
          rentPaise,
        });
        const { created_count: created, updated_count: updated, skipped_count: skipped } =
          data;
        const parts: string[] = [];
        if (created > 0) parts.push(`${created} new bill${created > 1 ? 's' : ''} created`);
        if (updated > 0) {
          parts.push(
            `${updated} bill${updated > 1 ? 's' : ''} updated to ₹${parsedRupees.toLocaleString('en-IN')}`
          );
        }
        showToast(
          `${parts.join(', ') || 'Bills ready'} for ${monthLabel}.${
            skipped > 0 ? ` (${skipped} paid bills preserved)` : ''
          }`
        );
        return true;
      } catch (err) {
        Alert.alert(
          'Generation Failed',
          err instanceof Error ? err.message : 'Could not generate bills.'
        );
        return false;
      }
    },
    [
      propertyId,
      monthIsoStart,
      monthLabel,
      missingRentResidents,
      unpaidExistingRentCount,
      generateBillsMutation,
      updateRentMutation,
      showToast,
    ]
  );

  const submitEditRent = useCallback(
    async (params: {
      resident: ResidentRentBillItem;
      editRentInputRupees: string;
    }): Promise<boolean> => {
      if (!propertyId || updateRentMutation.isPending) return false;
      const parsedRupees = parseFloat(params.editRentInputRupees.trim());
      if (isNaN(parsedRupees) || parsedRupees <= 0) {
        Alert.alert('Invalid Amount', 'Please enter a valid rent amount in Rupees.');
        return false;
      }

      try {
        await updateRentMutation.mutateAsync({
          propertyId,
          residentId: params.resident.resident_id,
          rentPaise: Math.round(parsedRupees * 100),
          monthIsoStart,
        });
        showToast(
          `Monthly rent for ${params.resident.full_name} set to ₹${parsedRupees.toLocaleString('en-IN')}.`
        );
        return true;
      } catch (err) {
        Alert.alert(
          'Update Failed',
          err instanceof Error ? err.message : 'Could not update rent.'
        );
        return false;
      }
    },
    [propertyId, monthIsoStart, updateRentMutation, showToast]
  );

  const submitSplitEb = useCallback(
    async (params: {
      selectedRoom: string;
      ebTotalRupeesInput: string;
    }): Promise<boolean> => {
      if (!propertyId || allocateEbMutation.isPending || !params.selectedRoom) {
        return false;
      }
      const parsedRupees = parseFloat(params.ebTotalRupeesInput.trim());
      if (isNaN(parsedRupees) || parsedRupees <= 0) {
        Alert.alert(
          'Invalid Amount',
          'Please enter a valid meter bill amount in Rupees.'
        );
        return false;
      }

      const roomResidents = allResidents.filter(
        (r) => r.room_number === params.selectedRoom
      );
      if (roomResidents.length === 0) {
        Alert.alert(
          'No Residents',
          `No active residents found in Room ${params.selectedRoom}.`
        );
        return false;
      }

      try {
        await allocateEbMutation.mutateAsync({
          propertyId,
          roomNumber: params.selectedRoom,
          monthIsoStart,
          monthIsoEnd,
          dueIsoDate,
          totalPaise: Math.round(parsedRupees * 100),
          residentIds: roomResidents.map((r) => r.id),
          notes: `${monthLabel} Room ${params.selectedRoom} Electricity Bill`,
        });
        showToast(
          `Split ₹${parsedRupees.toLocaleString('en-IN')} EB across ${roomResidents.length} resident${
            roomResidents.length > 1 ? 's' : ''
          } in Room ${params.selectedRoom}.`
        );
        return true;
      } catch (err) {
        Alert.alert(
          'EB Split Failed',
          err instanceof Error ? err.message : 'Could not allocate EB bill.'
        );
        return false;
      }
    },
    [
      propertyId,
      allResidents,
      monthIsoStart,
      monthIsoEnd,
      dueIsoDate,
      monthLabel,
      allocateEbMutation,
      showToast,
    ]
  );

  const handleToggleWashingMachine = useCallback(
    async (resident: ResidentRentBillItem) => {
      if (!propertyId) return;
      try {
        await toggleWmMutation.mutateAsync({
          propertyId,
          residentId: resident.resident_id,
          isEnabled: !resident.opt_in_wm,
          monthIsoStart,
        });
      } catch (err) {
        Alert.alert(
          'Update Error',
          err instanceof Error
            ? err.message
            : 'Could not update washing machine billing.'
        );
      }
    },
    [propertyId, monthIsoStart, toggleWmMutation]
  );

  const submitConfirmPayment = useCallback(
    async (
      chargeId: string,
      reportId?: string | null,
      method: PaymentMethod = 'upi'
    ): Promise<boolean> => {
      if (confirmPaymentMutation.isPending) return false;
      try {
        const data = await confirmPaymentMutation.mutateAsync({
          chargeId,
          reportId,
          method,
        });
        showToast(`Payment confirmed · Receipt ${data.receipt_number}`);
        return true;
      } catch (err) {
        Alert.alert(
          'Confirmation Failed',
          err instanceof Error ? err.message : 'Could not confirm payment.'
        );
        return false;
      }
    },
    [confirmPaymentMutation, showToast]
  );

  const submitRejectPayment = useCallback(
    async (reportId: string, reason: string): Promise<boolean> => {
      if (rejectPaymentMutation.isPending) return false;
      const trimmedReason = reason.trim();
      if (!trimmedReason) {
        Alert.alert(
          'Reason Required',
          'Please select a quick reason or provide details for rejecting this payment proof.'
        );
        return false;
      }
      try {
        await rejectPaymentMutation.mutateAsync({
          reportId,
          rejectionReason: trimmedReason,
        });
        showToast('Payment proof rejected · Resident can resubmit.');
        return true;
      } catch (err) {
        Alert.alert(
          'Rejection Failed',
          err instanceof Error ? err.message : 'Could not reject payment proof.'
        );
        return false;
      }
    },
    [rejectPaymentMutation, showToast]
  );

  const handleConfirmCombinedCashPayment = useCallback(
    async (chargeIds: string[]) => {
      if (confirmPaymentMutation.isPending || chargeIds.length === 0) return;
      const receipts: string[] = [];
      for (const chargeId of chargeIds) {
        try {
          const data = await confirmPaymentMutation.mutateAsync({
            chargeId,
            reportId: null,
            method: 'cash',
          });
          receipts.push(data.receipt_number);
        } catch (err) {
          Alert.alert(
            'Confirmation Failed',
            err instanceof Error ? err.message : 'Could not confirm payment.'
          );
          return;
        }
      }
      showToast(
        `Payment confirmed · Receipt${receipts.length > 1 ? 's' : ''}: ${receipts.join(', ')}`
      );
    },
    [confirmPaymentMutation, showToast]
  );

  const submitPartialPayment = useCallback(
    async (params: {
      chargeId: string;
      amountPaise: number;
      method: PaymentMethod;
      notes?: string;
    }): Promise<boolean> => {
      try {
        const res = await recordPartialMutation.mutateAsync({
          chargeId: params.chargeId,
          amountPaise: params.amountPaise,
          method: params.method,
          notes: params.notes || null,
        });
        showToast(
          res.is_fully_settled
            ? `Settled in full · Receipt #${res.receipt_number}`
            : `Recorded ${formatPaiseToRupees(res.allocated_paise)} · ${formatPaiseToRupees(
                res.remaining_paise
              )} due`
        );
        return true;
      } catch (err) {
        Alert.alert(
          'Payment Failed',
          err instanceof Error ? err.message : 'Could not record payment.'
        );
        return false;
      }
    },
    [recordPartialMutation, showToast]
  );

  const submitReverseOrCancelBill = useCallback(
    async (target: ReverseBillTarget, reason: string): Promise<boolean> => {
      try {
        const res =
          target.mode === 'reverse_payment'
            ? await reversePaymentsMutation.mutateAsync({
                chargeId: target.chargeId,
                reason,
              })
            : await cancelChargeMutation.mutateAsync({
                chargeId: target.chargeId,
                reason,
              });
        showToast(res.message);
        return true;
      } catch (err) {
        Alert.alert(
          target.mode === 'reverse_payment' ? 'Reverse Failed' : 'Cancel Failed',
          err instanceof Error ? err.message : 'Operation failed.'
        );
        return false;
      }
    },
    [reversePaymentsMutation, cancelChargeMutation, showToast]
  );

  return {
    generatingRent: generateBillsMutation.isPending,
    updatingRent: updateRentMutation.isPending,
    generatingEb: allocateEbMutation.isPending,
    confirmingPayment: confirmPaymentMutation.isPending,
    rejectingPayment: rejectPaymentMutation.isPending,
    recordingPartial: recordPartialMutation.isPending,
    reversingOrCancelling:
      reversePaymentsMutation.isPending || cancelChargeMutation.isPending,
    submitGenerateRent,
    submitEditRent,
    submitSplitEb,
    handleToggleWashingMachine,
    submitConfirmPayment,
    submitRejectPayment,
    handleConfirmCombinedCashPayment,
    submitPartialPayment,
    submitReverseOrCancelBill,
  };
}
