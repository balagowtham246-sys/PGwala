import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Info, MessageCircle, X } from 'lucide-react-native';

import { OwnerTheme } from '@/constants/theme';

export interface BillingUpiPromptBannerProps {
  onSetupUpi: () => void;
  onDismiss: () => void;
}

export function BillingUpiPromptBanner({
  onSetupUpi,
  onDismiss,
}: BillingUpiPromptBannerProps) {
  return (
    <View style={styles.upiPromptBanner}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add your UPI ID so residents can pay in one tap"
        style={({ pressed }) => [
          styles.upiPromptMain,
          pressed && styles.cardPressed,
        ]}
        onPress={onSetupUpi}>
        <View style={styles.upiPromptIconCircle}>
          <Info size={15} color={OwnerTheme.colors.primary} />
        </View>
        <Text style={styles.upiPromptText}>
          Add your UPI ID so residents can pay in one tap.{' '}
          <Text style={styles.upiPromptAction}>Set up ›</Text>
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss UPI setup banner"
        hitSlop={8}
        style={styles.upiPromptDismissBtn}
        onPress={onDismiss}>
        <X size={15} color={OwnerTheme.colors.textSecondary} />
      </Pressable>
    </View>
  );
}

export interface BillingResidentFilterBannerProps {
  residentName: string;
  onClear: () => void;
}

export function BillingResidentFilterBanner({
  residentName,
  onClear,
}: BillingResidentFilterBannerProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Filtered to ${residentName}. Show all`}
      style={({ pressed }) => [
        styles.residentFilterBanner,
        pressed && styles.cardPressed,
      ]}
      onPress={onClear}>
      <Text style={styles.residentFilterBannerText} numberOfLines={1}>
        Filtered to {residentName} ·{' '}
        <Text style={styles.residentFilterBannerAction}>Show all</Text>
      </Text>
      <X size={15} color={OwnerTheme.colors.primary} />
    </Pressable>
  );
}

export interface BillingBulkRemindBarProps {
  targetCount: number;
  contactIssueCount: number;
  onOpen: () => void;
}

export function BillingBulkRemindBar({
  targetCount,
  contactIssueCount,
  onOpen,
}: BillingBulkRemindBarProps) {
  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.bulkRemindBar,
        pressed && styles.cardPressed,
      ]}
      onPress={onOpen}>
      <View style={styles.bulkRemindLeft}>
        <View style={styles.bulkRemindIconCircle}>
          <MessageCircle size={16} color={OwnerTheme.colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.bulkRemindTitle}>
            Remind all unpaid ({targetCount})
          </Text>
          <Text style={styles.bulkRemindSub}>
            {contactIssueCount > 0
              ? `${contactIssueCount} contact issue${
                  contactIssueCount > 1 ? 's' : ''
                } flagged · tap to review & send`
              : 'Send WhatsApp reminders or copy summary'}
          </Text>
        </View>
      </View>
      <Text style={styles.bulkRemindAction}>Open ›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  upiPromptBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: OwnerTheme.colors.primaryLight,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: OwnerTheme.radius.sm,
    paddingLeft: 10,
    paddingRight: 6,
    paddingVertical: 7,
    marginBottom: 8,
    gap: 6,
  },
  upiPromptMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  upiPromptIconCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  upiPromptText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    color: OwnerTheme.colors.textPrimary,
    lineHeight: 16,
  },
  upiPromptAction: {
    fontWeight: '700',
    color: OwnerTheme.colors.primary,
  },
  upiPromptDismissBtn: {
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  residentFilterBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: OwnerTheme.colors.primaryLight,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: OwnerTheme.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 12,
  },
  residentFilterBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    color: OwnerTheme.colors.textPrimary,
  },
  residentFilterBannerAction: {
    fontWeight: '700',
    color: OwnerTheme.colors.primary,
  },
  bulkRemindBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: OwnerTheme.radius.md,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  bulkRemindLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    paddingRight: 8,
  },
  bulkRemindIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: OwnerTheme.colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bulkRemindTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: OwnerTheme.colors.textPrimary,
  },
  bulkRemindSub: {
    fontSize: 12,
    color: OwnerTheme.colors.textSecondary,
    marginTop: 1,
  },
  bulkRemindAction: {
    fontSize: 13,
    fontWeight: '700',
    color: OwnerTheme.colors.primary,
  },
  cardPressed: {
    opacity: 0.85,
  },
});
