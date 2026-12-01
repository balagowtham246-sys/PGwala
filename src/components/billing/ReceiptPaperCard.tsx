import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { AlertTriangle, CheckCircle2 } from 'lucide-react-native';

export interface PaymentDetail {
  id: string;
  property_id: string;
  resident_id: string;
  receipt_number: string;
  amount_paise: number;
  unallocated_amount_paise: number;
  method: 'cash' | 'upi';
  payment_date: string;
  status: 'approved' | 'reversed';
  notes: string | null;
  reversal_reason: string | null;
  reversed_at: string | null;
  created_at: string;
  resident?: {
    full_name: string;
    room_number: string;
  };
  property?: {
    name: string;
    address: string | null;
  };
  allocations?: {
    id: string;
    settled_amount_paise: number;
    status?: 'active' | 'reversed';
    charge: {
      category: string;
      description: string;
      billing_period_start: string;
      due_date: string;
      amount_paise: number;
    };
  }[];
}

export interface ReceiptPaperCardProps {
  payment: PaymentDetail;
  isReversed: boolean;
}

export function ReceiptPaperCard({
  payment,
  isReversed,
}: ReceiptPaperCardProps) {
  return (
    <View style={styles.receiptPaper}>
      <View style={styles.receiptHeader}>
        <View
          style={[
            styles.statusPill,
            isReversed ? styles.statusPillReversed : styles.statusPillVerified,
          ]}>
          {isReversed ? (
            <AlertTriangle size={14} color="#FCA5A5" />
          ) : (
            <CheckCircle2 size={14} color="#34D399" />
          )}
          <Text
            style={[
              styles.statusPillText,
              isReversed
                ? styles.statusPillTextReversed
                : styles.statusPillTextVerified,
            ]}>
            {isReversed ? 'REVERSED' : 'PAYMENT VERIFIED'}
          </Text>
        </View>
        <Text style={styles.totalAmount}>
          ₹{(payment.amount_paise / 100).toLocaleString('en-IN')}
        </Text>
        <Text style={styles.propertyName}>
          {payment.property?.name || 'PG Accommodation'}
        </Text>
        {payment.receipt_number ? (
          <Text style={styles.receiptNumber}>
            Receipt #{payment.receipt_number}
          </Text>
        ) : null}
      </View>

      <View style={styles.metaRow}>
        <View>
          <Text style={styles.metaLabel}>Resident</Text>
          <Text style={styles.metaVal}>
            {payment.resident?.full_name} (Room {payment.resident?.room_number})
          </Text>
        </View>
        <View style={styles.alignEnd}>
          <Text style={styles.metaLabel}>Payment Date</Text>
          <Text style={styles.metaVal}>{payment.payment_date}</Text>
        </View>
      </View>

      <View style={styles.metaRow}>
        <View>
          <Text style={styles.metaLabel}>Payment Method</Text>
          <Text style={styles.metaVal}>{payment.method.toUpperCase()}</Text>
        </View>
      </View>

      <View style={styles.dashedDivider} />

      <Text style={styles.sectionHeader}>Bill Details</Text>
      {payment.allocations && payment.allocations.length > 0 ? (
        payment.allocations.map((alloc, idx) => (
          <View key={alloc.id || idx} style={styles.chargeItemRow}>
            <View style={styles.chargeDescCol}>
              <Text style={styles.chargeItemDesc}>
                {alloc.charge?.description || 'Monthly Bill'}
                {alloc.status === 'reversed' ? ' (Reversed)' : ''}
              </Text>
            </View>
            <Text style={styles.chargeItemAmount}>
              ₹{(alloc.settled_amount_paise / 100).toLocaleString('en-IN')}
            </Text>
          </View>
        ))
      ) : (
        <Text style={styles.emptyNote}>Payment recorded for your account.</Text>
      )}

      {payment.notes && (
        <View style={styles.notesBox}>
          <Text style={styles.notesLabel}>Reference / Note:</Text>
          <Text style={styles.notesContent}>{payment.notes}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  receiptPaper: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  receiptHeader: {
    alignItems: 'center',
    backgroundColor: '#0F172A',
    marginHorizontal: -20,
    marginTop: -20,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 20,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    marginBottom: 18,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 10,
  },
  statusPillVerified: {
    backgroundColor: 'rgba(16,185,129,0.18)',
  },
  statusPillReversed: {
    backgroundColor: 'rgba(239,68,68,0.18)',
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  statusPillTextVerified: {
    color: '#34D399',
  },
  statusPillTextReversed: {
    color: '#FCA5A5',
  },
  totalAmount: {
    fontSize: 22,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  propertyName: {
    fontSize: 18,
    fontWeight: '800',
    color: '#CBD5E1',
  },
  receiptNumber: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
    marginTop: 6,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  alignEnd: {
    alignItems: 'flex-end',
  },
  metaLabel: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  metaVal: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 2,
  },
  dashedDivider: {
    height: 1,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderStyle: 'dashed',
    marginVertical: 14,
  },
  sectionHeader: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  chargeItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  chargeDescCol: {
    flex: 1,
    paddingRight: 8,
  },
  chargeItemDesc: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1E293B',
  },
  chargeItemAmount: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  emptyNote: {
    fontSize: 12,
    color: '#94A3B8',
    fontStyle: 'italic',
    paddingVertical: 6,
  },
  notesBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 10,
    marginTop: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  notesLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  notesContent: {
    fontSize: 13,
    color: '#334155',
    marginTop: 2,
  },
});
