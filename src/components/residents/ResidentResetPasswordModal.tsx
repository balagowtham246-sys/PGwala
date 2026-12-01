import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MessageCircle, RefreshCw, Share2, X } from 'lucide-react-native';

import { OwnerTheme } from '@/constants/theme';
import { buildWhatsAppReminderUrl } from '@/lib/billing-utils';

export function generateResidentTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = 'PG@';
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export interface ResidentResetPasswordModalProps {
  visible: boolean;
  fullName: string;
  roomNumber: string;
  phoneNumber: string | null;
  hasPhone: boolean;
  draftPassword: string;
  resetting: boolean;
  result: { email: string; password: string } | null;
  onChangeDraft: (val: string) => void;
  onRegenerate: () => void;
  onConfirm: () => void;
  onClose: () => void;
}

export function ResidentResetPasswordModal({
  visible,
  fullName,
  roomNumber,
  phoneNumber,
  hasPhone,
  draftPassword,
  resetting,
  result,
  onChangeDraft,
  onRegenerate,
  onConfirm,
  onClose,
}: ResidentResetPasswordModalProps) {
  const buildResetMessage = (res: { email: string; password: string }) =>
    `Hi ${fullName}, your PGwala password has been reset.\n${
      res.email ? `Email: ${res.email}\n` : ''
    }New Password: ${res.password}`;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!resetting) onClose();
      }}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>Reset Password</Text>
            <Pressable hitSlop={8} disabled={resetting} onPress={onClose}>
              <X size={20} color="#64748B" />
            </Pressable>
          </View>

          <Text style={styles.subtitle}>
            {fullName} · Room {roomNumber}
          </Text>

          {result ? (
            <>
              <View style={styles.resultBox}>
                {result.email ? (
                  <Text style={styles.resultEmail} selectable>
                    Email: {result.email}
                  </Text>
                ) : null}
                <Text style={styles.resultPassword} selectable>
                  New Password: {result.password}
                </Text>
              </View>

              <View style={styles.actionRow}>
                {hasPhone ? (
                  <Pressable
                    style={styles.whatsappActionBtn}
                    onPress={() => {
                      const url = buildWhatsAppReminderUrl(
                        phoneNumber,
                        buildResetMessage(result)
                      );
                      if (url) void Linking.openURL(url).catch(() => {});
                    }}>
                    <MessageCircle size={15} color="#FFFFFF" />
                    <Text style={styles.actionBtnText}>WhatsApp</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  style={styles.shareActionBtn}
                  onPress={() =>
                    void Share.share({
                      title: 'PGwala Password Reset',
                      message: buildResetMessage(result),
                    })
                  }>
                  <Share2 size={15} color="#FFFFFF" />
                  <Text style={styles.actionBtnText}>Share</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <>
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.input}
                  value={draftPassword}
                  onChangeText={onChangeDraft}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!resetting}
                />
                <Pressable style={styles.regenBtn} onPress={onRegenerate}>
                  <RefreshCw size={16} color={OwnerTheme.colors.primary} />
                </Pressable>
              </View>

              <Pressable
                disabled={resetting}
                style={[styles.submitBtn, resetting && styles.submitBtnDisabled]}
                onPress={onConfirm}>
                {resetting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitBtnText}>Set New Password</Text>
                )}
              </Pressable>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  subtitle: {
    fontSize: 12,
    color: '#64748B',
  },
  resultBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    gap: 4,
  },
  resultEmail: {
    fontSize: 12,
    color: '#475569',
  },
  resultPassword: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  whatsappActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: '#16A34A',
  },
  shareActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: OwnerTheme.colors.primary,
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  regenBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtn: {
    backgroundColor: OwnerTheme.colors.primary,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  submitBtnDisabled: {
    opacity: 0.6,
  },
  submitBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
