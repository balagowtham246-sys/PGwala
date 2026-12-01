import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ExternalLink, MessageCircle, Share2 } from 'lucide-react-native';

import {
  PrimaryButton,
  SecondaryButton,
  StatusBadge,
} from '@/components/ui/owner';
import { OwnerTheme } from '@/constants/theme';
import { WhatsAppRecipientLink } from '@/services/announcements.service';

export interface WhatsAppRecipientsCardProps {
  recipientCount: number;
  recipientsWithPhone: WhatsAppRecipientLink[];
  onOpenRecipient: (recipient: WhatsAppRecipientLink) => void;
  onShareGroup: () => void;
  onShareOtherApps: () => void;
}

export function WhatsAppRecipientsCard({
  recipientCount,
  recipientsWithPhone,
  onOpenRecipient,
  onShareGroup,
  onShareOtherApps,
}: WhatsAppRecipientsCardProps) {
  return (
    <View style={styles.card}>
      <View style={styles.whatsappHeaderRow}>
        <View style={styles.whatsappHeaderLeft}>
          <MessageCircle size={17} color={OwnerTheme.colors.success} />
          <Text style={styles.cardTitle}>WhatsApp Recipients</Text>
        </View>
        <StatusBadge
          label={`${recipientCount} matched`}
          variant="success"
          size="sm"
        />
      </View>

      <Text style={styles.whatsappSubtext}>
        Tap a resident to message on WhatsApp.
      </Text>

      {recipientsWithPhone.length > 0 ? (
        <View style={styles.recipientList}>
          {recipientsWithPhone.map((recipient, idx) => (
            <View
              key={recipient.id}
              style={[
                styles.recipientRow,
                idx === recipientsWithPhone.length - 1 &&
                  styles.recipientRowLast,
              ]}>
              <View style={styles.recipientInfo}>
                <Text style={styles.recipientName} numberOfLines={1}>
                  {recipient.fullName}
                </Text>
                {recipient.phoneNumber && (
                  <Text style={styles.recipientPhone}>
                    {recipient.phoneNumber}
                  </Text>
                )}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Send WhatsApp to ${recipient.fullName}`}
                onPress={() => onOpenRecipient(recipient)}
                style={({ pressed }) => [
                  styles.whatsappChipBtn,
                  pressed && styles.pressedOpacity,
                ]}>
                <ExternalLink size={13} color={OwnerTheme.colors.success} />
                <Text style={styles.whatsappChipBtnText}>Message</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.inlineHint}>
          None of the matched residents have a valid phone number on file for
          1-tap WhatsApp links.
        </Text>
      )}

      <PrimaryButton
        label="Share to PG WhatsApp Group"
        icon={MessageCircle}
        onPress={onShareGroup}
        style={styles.shareAgainBtn}
      />

      <SecondaryButton
        label="Share via Other Apps"
        icon={Share2}
        onPress={onShareOtherApps}
        style={styles.shareAgainBtn}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: OwnerTheme.colors.card,
    borderRadius: OwnerTheme.radius.card,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    padding: OwnerTheme.spacing.lg,
    ...OwnerTheme.shadow,
  },
  cardTitle: {
    ...OwnerTheme.typography.cardHeading,
  },
  whatsappHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 6,
  },
  whatsappHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  whatsappSubtext: {
    fontSize: 12,
    color: OwnerTheme.colors.textSecondary,
    lineHeight: 17,
    marginBottom: 10,
  },
  recipientList: {
    borderTopWidth: 1,
    borderTopColor: OwnerTheme.colors.borderLight,
  },
  recipientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: OwnerTheme.colors.borderLight,
    gap: 10,
  },
  recipientRowLast: {
    borderBottomWidth: 0,
  },
  recipientInfo: {
    flex: 1,
    minWidth: 0,
  },
  recipientName: {
    fontSize: 14,
    fontWeight: '600',
    color: OwnerTheme.colors.textPrimary,
  },
  recipientPhone: {
    fontSize: 12,
    color: OwnerTheme.colors.textSecondary,
    marginTop: 1,
  },
  whatsappChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: OwnerTheme.radius.full,
    backgroundColor: OwnerTheme.colors.successLight,
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  pressedOpacity: {
    opacity: 0.8,
  },
  whatsappChipBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: OwnerTheme.colors.success,
  },
  inlineHint: {
    fontSize: 12,
    color: OwnerTheme.colors.textSecondary,
    lineHeight: 17,
  },
  shareAgainBtn: {
    marginTop: 10,
  },
});
