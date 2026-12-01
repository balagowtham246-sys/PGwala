import React, { memo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Calendar, LogIn, MessageCircle } from 'lucide-react-native';

import { StatusBadge } from '@/components/ui/owner';
import { OwnerTheme } from '@/constants/theme';
import type {
  MovementLogItem,
  MovementResidentRecord,
} from '@/hooks/use-movement';
import {
  formatShortReturnDate,
  isLateReturn,
  isLeaveOverdue,
  isOnMultiDayLeave,
} from '@/lib/movement-utils';
import {
  formatGateEventTimestamp,
  toSentenceCaseStatus,
} from '@/lib/ux-utils';

export interface OwnerGateResidentCardProps {
  resident: MovementResidentRecord;
  currentStatus: 'IN' | 'OUT';
  latestLog?: MovementLogItem;
  isToggling: boolean;
  onOpenProfile: (residentId: string) => void;
  onMarkLeave: (resident: MovementResidentRecord) => void;
  onMarkInside: (resident: MovementResidentRecord) => void;
  onWhatsAppCheckIn: (
    resident: MovementResidentRecord,
    isLate: boolean,
    expectedReturn?: string | null
  ) => void;
}

export const OwnerGateResidentCard = memo(function OwnerGateResidentCard({
  resident,
  currentStatus,
  latestLog,
  isToggling,
  onOpenProfile,
  onMarkLeave,
  onMarkInside,
  onWhatsAppCheckIn,
}: OwnerGateResidentCardProps) {
  const isInside = currentStatus === 'IN';
  const isOutside = currentStatus === 'OUT';
  const onLeave = isOnMultiDayLeave(latestLog);
  const leaveOverdue =
    onLeave && isLeaveOverdue(latestLog?.expected_return_date);
  const isLate = Boolean(
    isOutside &&
      latestLog &&
      isLateReturn(
        latestLog.expected_return_time,
        undefined,
        latestLog.expected_return_date
      )
  );

  const initials =
    resident.full_name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'R';

  const dinnerIncluded = isInside || (!onLeave && Boolean(latestLog?.food_required));
  const hasValidPhone =
    (resident.phone_number ?? '').replace(/\D/g, '').length >= 10;

  return (
    <View style={[styles.residentCard, isLate && styles.residentCardLate]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open profile for ${resident.full_name}`}
        style={({ pressed }) => [pressed && styles.cardPressed]}
        onPress={() => onOpenProfile(resident.id)}>
        <View style={styles.residentCardHeader}>
          <View style={styles.headerLeft}>
            <View
              style={[
                styles.avatar,
                isLate
                  ? styles.avatarLate
                  : isInside
                    ? styles.avatarInside
                    : onLeave
                      ? styles.avatarLeave
                      : styles.avatarOut,
              ]}>
              <Text
                style={[
                  styles.avatarText,
                  isLate
                    ? styles.avatarTextLate
                    : isInside
                      ? styles.avatarTextInside
                      : onLeave
                        ? styles.avatarTextLeave
                        : styles.avatarTextOut,
                ]}>
                {initials}
              </Text>
            </View>
            <View style={styles.nameCol}>
              <Text style={styles.residentName} numberOfLines={1}>
                {resident.full_name}
              </Text>
              <Text style={styles.residentRoom} numberOfLines={1}>
                Room {resident.room_number}
                {latestLog
                  ? ` · ${isInside ? 'In' : onLeave ? 'On leave' : 'Out'} ${formatGateEventTimestamp(latestLog.event_time)}`
                  : ' · No gate logs yet'}
              </Text>
            </View>
          </View>

          <View style={styles.badgeRow}>
            {isLate && (
              <StatusBadge
                label={leaveOverdue ? 'Overdue' : toSentenceCaseStatus('late')}
                variant="danger"
                size="sm"
              />
            )}
            {onLeave ? (
              <View style={styles.onLeavePill}>
                <Text style={styles.onLeavePillText}>On Leave</Text>
              </View>
            ) : (
              <StatusBadge
                label={toSentenceCaseStatus(isInside ? 'inside' : 'outside')}
                variant={isInside ? 'success' : 'warning'}
                size="sm"
              />
            )}
          </View>
        </View>

        <View style={styles.metaChipsRow}>
          {isOutside && latestLog?.purpose ? (
            <View style={styles.neutralChip}>
              <Text style={styles.neutralChipText}>{latestLog.purpose}</Text>
            </View>
          ) : null}

          {onLeave && latestLog?.expected_return_date ? (
            <View
              style={[
                styles.leaveDateChip,
                leaveOverdue && styles.lateChipBg,
              ]}>
              <Text
                style={[
                  styles.leaveDateChipText,
                  leaveOverdue && styles.lateChipText,
                ]}>
                Returns {formatShortReturnDate(latestLog.expected_return_date)}
              </Text>
            </View>
          ) : isOutside && latestLog?.expected_return_time ? (
            <View style={[styles.neutralChip, isLate && styles.lateChipBg]}>
              <Text
                style={[styles.neutralChipText, isLate && styles.lateChipText]}>
                ETA {latestLog.expected_return_time}
              </Text>
            </View>
          ) : null}

          <View
            style={[
              styles.neutralChip,
              dinnerIncluded && styles.dinnerIncludedChip,
            ]}>
            <Text
              style={[
                styles.dinnerChipText,
                dinnerIncluded && styles.dinnerIncludedChipText,
              ]}>
              {onLeave
                ? 'Meals: Paused'
                : `Dinner: ${isInside || latestLog?.food_required ? 'Yes' : 'No'}`}
            </Text>
          </View>
        </View>
      </Pressable>

      {isInside ? (
        <View style={styles.cardActionRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Mark ${resident.full_name} on multi-day leave`}
            disabled={isToggling}
            style={({ pressed }) => [
              styles.ownerOverrideBtn,
              styles.markLeaveBtn,
              isToggling && styles.disabledBtn,
              pressed && styles.cardPressed,
            ]}
            onPress={() => onMarkLeave(resident)}>
            <Calendar size={14} color="#6D28D9" />
            <Text style={styles.markLeaveText}>Mark Leave</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.cardActionRow}>
          {hasValidPhone && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Send WhatsApp safety check-in to ${resident.full_name}`}
              style={({ pressed }) => [
                styles.checkInBtn,
                isLate && styles.checkInBtnLate,
                pressed && styles.cardPressed,
              ]}
              onPress={() =>
                onWhatsAppCheckIn(
                  resident,
                  isLate,
                  latestLog?.expected_return_time
                )
              }>
              <MessageCircle
                size={14}
                color={isLate ? '#B91C1C' : '#15803D'}
              />
              <Text
                style={[
                  styles.checkInBtnText,
                  isLate && styles.checkInBtnTextLate,
                ]}
                numberOfLines={1}>
                {isLate ? 'Late Check-In' : 'WhatsApp'}
              </Text>
            </Pressable>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Mark ${resident.full_name} inside`}
            disabled={isToggling}
            style={({ pressed }) => [
              styles.ownerOverrideBtn,
              styles.ownerOverrideBtnIn,
              isToggling && styles.disabledBtn,
              pressed && styles.cardPressed,
            ]}
            onPress={() => onMarkInside(resident)}>
            {isToggling ? (
              <ActivityIndicator size="small" color="#047857" />
            ) : (
              <>
                <LogIn size={14} color="#047857" />
                <Text style={styles.ownerOverrideBtnTextIn}>Mark In</Text>
              </>
            )}
          </Pressable>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  residentCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: OwnerTheme.radius.card,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    padding: 14,
  },
  residentCardLate: {
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
  },
  cardPressed: { opacity: 0.88 },
  disabledBtn: { opacity: 0.6 },
  residentCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    paddingRight: 8,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLate: { backgroundColor: '#FEE2E2' },
  avatarInside: { backgroundColor: '#DCFCE7' },
  avatarLeave: { backgroundColor: '#EDE9FE' },
  avatarOut: { backgroundColor: '#FEF3C7' },
  avatarText: { fontSize: 12, fontWeight: '800' },
  avatarTextLate: { color: '#B91C1C' },
  avatarTextInside: { color: '#15803D' },
  avatarTextLeave: { color: '#6D28D9' },
  avatarTextOut: { color: '#B45309' },
  nameCol: { flex: 1, minWidth: 0 },
  residentName: {
    fontSize: 16,
    fontWeight: '600',
    color: OwnerTheme.colors.textPrimary,
  },
  residentRoom: {
    fontSize: 12,
    color: OwnerTheme.colors.textSecondary,
    marginTop: 2,
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  onLeavePill: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  onLeavePillText: { fontSize: 11, fontWeight: '700', color: '#6D28D9' },
  metaChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  neutralChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  neutralChipText: { fontSize: 11, fontWeight: '600', color: '#334155' },
  leaveDateChip: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  leaveDateChipText: { fontSize: 11, fontWeight: '700', color: '#6D28D9' },
  lateChipBg: { backgroundColor: '#FEE2E2' },
  lateChipText: { color: '#B91C1C' },
  dinnerIncludedChip: { backgroundColor: '#DCFCE7' },
  dinnerChipText: { fontSize: 11, fontWeight: '600', color: '#64748B' },
  dinnerIncludedChipText: { color: '#15803D' },
  cardActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  ownerOverrideBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: OwnerTheme.radius.sm,
    borderWidth: 1,
  },
  markLeaveBtn: {
    backgroundColor: '#FAF5FF',
    borderColor: '#DDD6FE',
  },
  markLeaveText: { fontSize: 12, fontWeight: '700', color: '#6D28D9' },
  ownerOverrideBtnIn: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  ownerOverrideBtnTextIn: { fontSize: 12, fontWeight: '700', color: '#047857' },
  checkInBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: OwnerTheme.radius.sm,
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  checkInBtnLate: { backgroundColor: '#FEE2E2', borderColor: '#FECACA' },
  checkInBtnText: { fontSize: 12, fontWeight: '700', color: '#15803D' },
  checkInBtnTextLate: { color: '#B91C1C' },
});
