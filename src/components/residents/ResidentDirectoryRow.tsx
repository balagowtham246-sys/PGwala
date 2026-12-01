import React, { memo } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronRight, MessageCircle, Phone } from 'lucide-react-native';

import { StatusBadge } from '@/components/ui/owner';
import { OwnerTheme } from '@/constants/theme';
import {
  buildWhatsAppReminderUrl,
  formatPaiseToRupees,
} from '@/lib/billing-utils';
import { toSentenceCaseStatus } from '@/lib/ux-utils';
import type { ResidentDirectoryItem } from '@/services/residents.service';

export interface ResidentDirectoryRowProps {
  resident: ResidentDirectoryItem;
  isFirst: boolean;
  isLast: boolean;
  onPress: (id: string) => void;
}

export const ResidentDirectoryRow = memo(function ResidentDirectoryRow({
  resident,
  isFirst,
  isLast,
  onPress,
}: ResidentDirectoryRowProps) {
  const bedPart = resident.bedLabel ? resident.bedLabel : 'Bed unassigned';
  const duesPart =
    resident.pendingDuesPaise > 0
      ? `${formatPaiseToRupees(resident.pendingDuesPaise)} due`
      : 'Paid';
  const subtitleText = `${bedPart} · ${duesPart}`;
  const statusLabel = toSentenceCaseStatus(resident.gateStatus);
  const statusVariant = resident.gateStatus === 'IN' ? 'success' : 'warning';
  const phoneDigits = (resident.phoneNumber ?? '').replace(/\D/g, '');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${resident.fullName}, ${subtitleText}, ${statusLabel}`}
      onPress={() => onPress(resident.id)}
      style={({ pressed }) => [
        styles.residentRow,
        styles.residentRowSectionItem,
        isFirst && styles.residentRowFirst,
        isLast ? styles.residentRowLast : styles.residentRowDivider,
        pressed && styles.residentRowPressed,
      ]}>
      <View style={styles.residentMain}>
        <Text style={styles.residentName} numberOfLines={1}>
          {resident.fullName}
        </Text>
        <Text
          style={[
            styles.residentMeta,
            resident.pendingDuesPaise > 0 && styles.dueText,
          ]}
          numberOfLines={1}>
          {subtitleText}
        </Text>
      </View>

      <View style={styles.residentRight}>
        {phoneDigits.length >= 10 && (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`WhatsApp ${resident.fullName}`}
              hitSlop={6}
              style={({ pressed }) => [
                styles.whatsappBtn,
                pressed && styles.iconBtnPressed,
              ]}
              onPress={(e) => {
                e.stopPropagation();
                const msg =
                  resident.pendingDuesPaise > 0
                    ? `Hi ${resident.fullName}, friendly reminder regarding your pending PG dues of ${formatPaiseToRupees(resident.pendingDuesPaise)}.`
                    : `Hi ${resident.fullName}, reaching out regarding your PG stay (Room ${resident.roomNumber}).`;
                const url = buildWhatsAppReminderUrl(resident.phoneNumber, msg);
                if (url) {
                  Linking.openURL(url).catch(() => {
                    Alert.alert('WhatsApp Unavailable', 'Could not open WhatsApp.');
                  });
                }
              }}>
              <MessageCircle size={14} color="#15803D" />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Call ${resident.fullName}`}
              hitSlop={6}
              style={({ pressed }) => [
                styles.callBtn,
                pressed && styles.iconBtnPressed,
              ]}
              onPress={(e) => {
                e.stopPropagation();
                Linking.openURL(`tel:${phoneDigits}`).catch(() => {
                  Alert.alert('Unable to Call', 'Could not open the phone dialer.');
                });
              }}>
              <Phone size={14} color={OwnerTheme.colors.primary} />
            </Pressable>
          </>
        )}
        <View style={styles.badgesCol}>
          <StatusBadge label={statusLabel} variant={statusVariant} size="sm" />
        </View>
        <ChevronRight size={16} color={OwnerTheme.colors.textMuted} />
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  residentRowSectionItem: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: OwnerTheme.colors.border,
  },
  residentRowFirst: {
    borderTopWidth: 1,
    borderTopLeftRadius: OwnerTheme.radius.card,
    borderTopRightRadius: OwnerTheme.radius.card,
  },
  residentRowLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: OwnerTheme.radius.card,
    borderBottomRightRadius: OwnerTheme.radius.card,
    marginBottom: 14,
  },
  residentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 10,
    backgroundColor: OwnerTheme.colors.card,
  },
  residentRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: OwnerTheme.colors.borderLight,
  },
  residentRowPressed: {
    backgroundColor: OwnerTheme.colors.surfaceElevated,
  },
  residentMain: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  residentName: {
    fontSize: 15,
    fontWeight: '700',
    color: OwnerTheme.colors.textPrimary,
  },
  residentMeta: {
    fontSize: 13,
    fontWeight: '500',
    color: OwnerTheme.colors.textSecondary,
  },
  residentRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  whatsappBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  callBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: OwnerTheme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnPressed: {
    opacity: 0.7,
  },
  badgesCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  dueText: {
    fontSize: 12,
    fontWeight: '700',
    color: OwnerTheme.colors.danger,
  },
});
