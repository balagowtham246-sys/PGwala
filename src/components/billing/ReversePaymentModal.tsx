import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AlertTriangle } from 'lucide-react-native';

const REVERSAL_PRESETS = [
  'Cheque / UPI bounced or recalled',
  'Entered duplicate payment in error',
  'Incorrect resident or room credited',
  'Resident requested payment refund',
];

export interface ReversePaymentModalProps {
  visible: boolean;
  receiptNumber?: string;
  amountPaise: number;
  reason: string;
  reversing: boolean;
  onChangeReason: (val: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}

export function ReversePaymentModal({
  visible,
  receiptNumber,
  amountPaise,
  reason,
  reversing,
  onChangeReason,
  onConfirm,
  onClose,
}: ReversePaymentModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!reversing) onClose();
      }}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <Text style={styles.modalTitle}>Reverse Payment Receipt</Text>
          <Text style={styles.modalSubtitle}>
            Receipt {receiptNumber} • ₹
            {(amountPaise / 100).toLocaleString('en-IN')}
          </Text>

          <View style={styles.warningBox}>
            <AlertTriangle size={18} color="#D97706" />
            <Text style={styles.warningText}>
              Reversing will immediately reopen all settled charges as
              outstanding and cancel any advance credit from this payment.
            </Text>
          </View>

          <Text style={styles.inputLabel}>Preset Reasons</Text>
          <View style={styles.presetChipsRow}>
            {REVERSAL_PRESETS.map((chip) => (
              <Pressable
                key={chip}
                style={[
                  styles.presetChip,
                  reason === chip && styles.presetChipActive,
                ]}
                onPress={() => onChangeReason(chip)}>
                <Text
                  style={[
                    styles.presetChipText,
                    reason === chip && styles.presetChipTextActive,
                  ]}>
                  {chip}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.inputLabel}>Reversal Reason *</Text>
          <TextInput
            style={[styles.input, styles.reasonInput]}
            multiline
            placeholder="Provide reason for reversing this payment..."
            placeholderTextColor="#94A3B8"
            value={reason}
            onChangeText={onChangeReason}
          />

          <View style={styles.modalBtnRow}>
            <Pressable
              disabled={reversing}
              style={styles.modalCancelBtn}
              onPress={onClose}>
              <Text style={styles.modalCancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              disabled={reversing || !reason.trim()}
              style={[
                styles.modalDangerBtn,
                (reversing || !reason.trim()) && styles.btnDisabled,
              ]}
              onPress={onConfirm}>
              {reversing ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.modalDangerText}>Confirm Reversal</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: 13,
    color: '#64748B',
    marginBottom: 14,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FECACA',
    marginBottom: 14,
    gap: 10,
  },
  warningText: {
    flex: 1,
    fontSize: 12,
    color: '#991B1B',
    lineHeight: 16,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
    marginBottom: 16,
  },
  reasonInput: {
    height: 75,
    textAlignVertical: 'top',
  },
  presetChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  presetChipActive: {
    backgroundColor: '#FEE2E2',
    borderColor: '#EF4444',
  },
  presetChipText: {
    fontSize: 11,
    color: '#475569',
    fontWeight: '600',
  },
  presetChipTextActive: {
    color: '#DC2626',
    fontWeight: '700',
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    alignItems: 'center',
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  modalDangerBtn: {
    flex: 1,
    paddingVertical: 12,
    backgroundColor: '#DC2626',
    borderRadius: 8,
    alignItems: 'center',
  },
  modalDangerText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  btnDisabled: {
    opacity: 0.6,
  },
});
