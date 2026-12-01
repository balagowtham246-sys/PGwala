import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { AlertTriangle, Share2 } from 'lucide-react-native';

import {
  PaymentDetail,
  ReceiptPaperCard,
} from '@/components/billing/ReceiptPaperCard';
import { ReversePaymentModal } from '@/components/billing/ReversePaymentModal';
import { OwnerHeader } from '@/components/ui/owner';
import { useAuth } from '@/context/auth-context';
import { buildPaymentReceiptShareText } from '@/lib/billing-utils';
import { extractErrorMessage } from '@/lib/error-utils';
import { invalidatePrefix } from '@/lib/query-cache';
import { queryKeys } from '@/lib/query-keys';
import { supabase } from '@/lib/supabase';
import { BILLING_CACHE_PREFIX } from '@/services/billing.service';

export default function ReceiptDetailScreen() {
  const qc = useQueryClient();
  const { user, profile } = useAuth();
  const userId = user?.id;
  const { id } = useLocalSearchParams<{ id?: string }>();

  const [loading, setLoading] = useState(true);
  const [payment, setPayment] = useState<PaymentDetail | null>(null);
  const [reversing, setReversing] = useState(false);
  const [showReverseModal, setShowReverseModal] = useState(false);
  const [reversalReason, setReversalReason] = useState('');

  const fetchReceiptDetail = useCallback(async () => {
    if (!id || !userId) return null;
    const { data, error } = await supabase
      .from('payments')
      .select(`
        id,
        property_id,
        resident_id,
        receipt_number,
        amount_paise,
        unallocated_amount_paise,
        method,
        payment_date,
        status,
        notes,
        reversal_reason,
        reversed_at,
        created_at,
        resident:residents (
          full_name,
          room_number
        ),
        property:properties (
          name,
          address
        ),
        allocations:payment_allocations (
          id,
          status,
          settled_amount_paise,
          charge:charges (
            category,
            description,
            billing_period_start,
            due_date,
            amount_paise
          )
        )
      `)
      .eq('id', id)
      .single();

    if (error) throw error;
    return (data as unknown as PaymentDetail) || null;
  }, [id, userId]);

  const loadReceipt = useCallback(async () => {
    if (!id || !userId) return;
    try {
      setLoading(true);
      const detail = await fetchReceiptDetail();
      setPayment(detail);
    } catch (err: unknown) {
      console.error('[ReceiptDetail] Error loading receipt:', err);
      Alert.alert(
        'Load Failed',
        extractErrorMessage(err, 'Could not load receipt details.')
      );
    } finally {
      setLoading(false);
    }
  }, [id, userId, fetchReceiptDetail]);

  useEffect(() => {
    if (!id || !userId) return;
    let cancelled = false;
    void fetchReceiptDetail()
      .then((detail) => {
        if (!cancelled) {
          setPayment(detail);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error('[ReceiptDetail] Error loading receipt:', err);
        Alert.alert(
          'Load Failed',
          extractErrorMessage(err, 'Could not load receipt details.')
        );
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [id, userId, fetchReceiptDetail]);

  const handleOpenReverseModal = () => {
    setReversalReason('');
    setShowReverseModal(true);
  };

  const handleConfirmReversal = async () => {
    if (!payment || reversing) return;
    const trimmed = reversalReason.trim();
    if (!trimmed) {
      Alert.alert('Reason Required', 'Please provide a valid reversal reason.');
      return;
    }

    setReversing(true);
    try {
      const { data, error } = await supabase.rpc('reverse_payment', {
        p_payment_id: payment.id,
        p_reversal_reason: trimmed,
      });

      if (error) throw error;
      if (!data?.success) {
        Alert.alert(
          'Reversal Failed',
          data?.error || 'Could not reverse payment.'
        );
        return;
      }

      setShowReverseModal(false);
      setReversalReason('');
      void invalidatePrefix(BILLING_CACHE_PREFIX);
      void qc.invalidateQueries({ queryKey: queryKeys.billing.all });
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard.all });
      Alert.alert(
        'Payment Reversed',
        data.message || 'Receipt marked as reversed.'
      );
      await loadReceipt();
    } catch (err: unknown) {
      Alert.alert(
        'Error',
        extractErrorMessage(err, 'Failed to reverse payment.')
      );
    } finally {
      setReversing(false);
    }
  };

  const isOwner = profile?.role === 'owner';
  const isReversed = payment?.status === 'reversed';

  const handleShareReceipt = useCallback(async () => {
    if (!payment) return;
    try {
      const message = buildPaymentReceiptShareText({
        receiptNumber: payment.receipt_number,
        propertyName: payment.property?.name || 'PG Accommodation',
        propertyAddress: payment.property?.address,
        residentName: payment.resident?.full_name || 'Resident',
        roomNumber: payment.resident?.room_number,
        amountPaise: payment.amount_paise,
        method: payment.method,
        paymentDate: payment.payment_date,
        status: payment.status,
        notes: payment.notes,
        allocations: (payment.allocations ?? []).map((alloc) => ({
          description: alloc.charge?.description || 'Monthly Bill',
          amountPaise: alloc.settled_amount_paise,
          status: alloc.status,
        })),
      });
      await Share.share({
        title: `Rent Receipt ${payment.receipt_number}`,
        message,
      });
    } catch (err: unknown) {
      Alert.alert(
        'Share Failed',
        extractErrorMessage(err, 'Could not open the share sheet.')
      );
    }
  }, [payment]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <OwnerHeader
        title="Payment Summary"
        subtitle={payment?.payment_date || 'Loading...'}
        showBack
        rightAction={
          payment ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Share payment receipt"
              style={({ pressed }) => [
                styles.headerShareBtn,
                pressed && styles.btnDisabled,
              ]}
              onPress={handleShareReceipt}>
              <Share2 size={15} color="#0284C7" />
              <Text style={styles.headerShareText}>Share</Text>
            </Pressable>
          ) : undefined
        }
      />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color="#0284C7" />
            <Text style={styles.loadingText}>Fetching payment receipt...</Text>
          </View>
        ) : !payment ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>Receipt record not found.</Text>
          </View>
        ) : (
          <>
            {isReversed && (
              <View style={styles.reversedBanner}>
                <AlertTriangle size={20} color="#DC2626" />
                <View style={styles.flexOne}>
                  <Text style={styles.reversedTitle}>PAYMENT REVERSED</Text>
                  <Text style={styles.reversedSub}>
                    Reason: {payment.reversal_reason || 'Reversed by owner'}
                  </Text>
                  {payment.reversed_at && (
                    <Text style={styles.reversedDate}>
                      On {new Date(payment.reversed_at).toLocaleString('en-IN')}
                    </Text>
                  )}
                </View>
              </View>
            )}

            <ReceiptPaperCard payment={payment} isReversed={isReversed} />

            {/* 1-Tap Share Receipt Action */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Share payment receipt"
              style={({ pressed }) => [
                styles.shareReceiptBtn,
                pressed && styles.shareReceiptBtnPressed,
              ]}
              onPress={handleShareReceipt}>
              <Share2 size={16} color="#FFFFFF" />
              <Text style={styles.shareReceiptBtnText}>Share Receipt</Text>
            </Pressable>

            {/* Owner Reversal Button */}
            {isOwner && !isReversed && (
              <View style={styles.reversalWrap}>
                <Pressable
                  disabled={reversing}
                  style={({ pressed }) => [
                    styles.reverseBtn,
                    reversing && styles.btnDisabled,
                    pressed && styles.reverseBtnPressed,
                  ]}
                  onPress={handleOpenReverseModal}>
                  {reversing ? (
                    <ActivityIndicator color="#DC2626" size="small" />
                  ) : (
                    <Text style={styles.reverseBtnText}>
                      Reverse This Payment
                    </Text>
                  )}
                </Pressable>
                <Text style={styles.reversalHint}>
                  Re-opens settled charges as unpaid.
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>

      <ReversePaymentModal
        visible={showReverseModal}
        receiptNumber={payment?.receipt_number}
        amountPaise={payment?.amount_paise || 0}
        reason={reversalReason}
        reversing={reversing}
        onChangeReason={setReversalReason}
        onConfirm={() => void handleConfirmReversal()}
        onClose={() => setShowReverseModal(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  flexOne: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 40,
  },
  loadingBox: {
    padding: 30,
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: '#64748B',
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    padding: 20,
    borderRadius: 12,
    alignItems: 'center',
  },
  errorText: {
    fontSize: 14,
    color: '#DC2626',
    fontWeight: '600',
  },
  reversedBanner: {
    flexDirection: 'row',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    gap: 10,
  },
  reversedTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#DC2626',
  },
  reversedSub: {
    fontSize: 12,
    color: '#7F1D1D',
    marginTop: 2,
  },
  reversedDate: {
    fontSize: 11,
    color: '#991B1B',
    marginTop: 2,
  },
  reversalWrap: {
    marginTop: 14,
    alignItems: 'center',
  },
  headerShareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  headerShareText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0284C7',
  },
  shareReceiptBtn: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#0284C7',
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 20,
  },
  shareReceiptBtnPressed: {
    opacity: 0.86,
  },
  shareReceiptBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  reverseBtn: {
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 24,
    alignItems: 'center',
    width: '100%',
  },
  reverseBtnPressed: {
    backgroundColor: '#FEE2E2',
  },
  reverseBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#DC2626',
  },
  reversalHint: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    paddingHorizontal: 12,
  },
  btnDisabled: {
    opacity: 0.6,
  },
});
