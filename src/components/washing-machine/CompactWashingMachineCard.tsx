import React from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { ChevronRight, Disc3 } from 'lucide-react-native';

import { OwnerTheme } from '@/constants/theme';
import { toSentenceCaseStatus } from '@/lib/ux-utils';
import type {
  WashingMachineRequestStatus,
  WashingMachineUnitData,
} from '@/services/washing-machine.service';

export interface CompactWashingMachineCardProps {
  loading: boolean;
  isUserWashing: boolean;
  residentEnabled: boolean;
  requestStatus: WashingMachineRequestStatus;
  hasFree: boolean;
  freeCount: number;
  activeCount: number;
  myOccupiedMachine?: WashingMachineUnitData;
  inQueue: boolean;
  queueEligible: boolean;
  queueActionLoading: boolean;
  style?: StyleProp<ViewStyle>;
  onOpenPopup: () => void;
  onJoinQueue: () => void;
  modalElement: React.ReactNode;
}

export function CompactWashingMachineCard({
  loading,
  isUserWashing,
  residentEnabled,
  requestStatus,
  hasFree,
  freeCount,
  activeCount,
  myOccupiedMachine,
  inQueue,
  queueEligible,
  queueActionLoading,
  style,
  onOpenPopup,
  onJoinQueue,
  modalElement,
}: CompactWashingMachineCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Washing machine live usage popup"
      style={({ pressed }) => [
        styles.compactCard,
        style,
        pressed && styles.cardPressed,
      ]}
      onPress={onOpenPopup}>
      <View style={styles.compactHeaderRow}>
        <View
          style={[
            styles.compactIconWrap,
            isUserWashing
              ? styles.iconWrapActiveWash
              : !residentEnabled
                ? styles.iconWrapDisabled
                : hasFree
                  ? styles.iconWrapFree
                  : styles.iconWrapInUse,
          ]}>
          <Disc3 size={18} color={OwnerTheme.colors.primary} />
        </View>
        <View
          style={[
            styles.compactPill,
            isUserWashing
              ? styles.pillActiveWash
              : !residentEnabled
                ? styles.pillDisabled
                : hasFree
                  ? styles.pillFree
                  : styles.pillInUse,
          ]}>
          <Text
            style={[
              styles.compactPillText,
              isUserWashing
                ? styles.textActiveWash
                : !residentEnabled
                  ? styles.textDisabled
                  : hasFree
                    ? styles.textFree
                    : styles.textInUse,
            ]}>
            {loading
              ? '...'
              : isUserWashing
                ? toSentenceCaseStatus('your_wash')
                : !residentEnabled
                  ? toSentenceCaseStatus('not_enabled')
                  : hasFree
                    ? `${freeCount} free`
                    : toSentenceCaseStatus('all_in_use')}
          </Text>
        </View>
      </View>

      <View style={styles.titleBlock}>
        <Text style={styles.compactCardTitle} numberOfLines={1}>
          Washing Machines
        </Text>
        <Text style={styles.compactCardSubtitle} numberOfLines={2}>
          {loading
            ? 'Checking status...'
            : isUserWashing
              ? `In Wash: ${myOccupiedMachine?.machine_name || 'Unit'}`
              : !residentEnabled
                ? requestStatus === 'pending'
                  ? 'Request pending approval'
                  : 'Owner enablement required'
                : hasFree
                  ? `${freeCount} of ${activeCount} available`
                  : inQueue
                    ? 'In queue • Notify when free'
                    : 'All machines are currently busy'}
        </Text>
      </View>

      {queueEligible && !inQueue ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Join washing machine queue"
          disabled={queueActionLoading}
          style={({ pressed }) => [
            styles.compactTouchPill,
            pressed && styles.btnPressed,
            queueActionLoading && styles.btnDisabled,
          ]}
          onPress={(e) => {
            e?.stopPropagation?.();
            onJoinQueue();
          }}>
          <Text style={styles.compactTouchPillText}>Join queue</Text>
          <ChevronRight size={13} color="#0284C7" />
        </Pressable>
      ) : (
        <View
          style={[
            styles.compactTouchPill,
            queueEligible && inQueue && styles.compactTouchPillQueued,
          ]}>
          <Text
            style={[
              styles.compactTouchPillText,
              queueEligible && inQueue && styles.compactTouchPillTextQueued,
            ]}>
            {isUserWashing
              ? 'Manage Wash'
              : !residentEnabled
                ? 'Request Access'
                : queueEligible && inQueue
                  ? 'In queue'
                  : 'Choose Machine'}
          </Text>
          <ChevronRight
            size={13}
            color={queueEligible && inQueue ? '#15803D' : '#0284C7'}
          />
        </View>
      )}

      {modalElement}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  compactCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
    justifyContent: 'space-between',
    minHeight: 140,
  },
  cardPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  compactHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  compactIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconWrapFree: { backgroundColor: '#DCFCE7' },
  iconWrapInUse: { backgroundColor: '#FEF3C7' },
  iconWrapActiveWash: { backgroundColor: '#E0F2FE' },
  iconWrapDisabled: { backgroundColor: '#F1F5F9' },
  compactPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  pillFree: { backgroundColor: '#DCFCE7' },
  pillInUse: { backgroundColor: '#FEF3C7' },
  pillActiveWash: { backgroundColor: '#E0F2FE' },
  pillDisabled: { backgroundColor: '#F1F5F9' },
  compactPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  textFree: { color: '#16A34A' },
  textInUse: { color: '#D97706' },
  textActiveWash: { color: '#0284C7' },
  textDisabled: { color: '#64748B' },
  titleBlock: {
    flex: 1,
    justifyContent: 'center',
    marginVertical: 4,
  },
  compactCardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  compactCardSubtitle: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 15,
  },
  compactTouchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F0F9FF',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    marginTop: 4,
  },
  compactTouchPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0284C7',
  },
  compactTouchPillQueued: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  compactTouchPillTextQueued: {
    color: '#15803D',
  },
  btnPressed: { opacity: 0.8 },
  btnDisabled: { opacity: 0.5 },
});
