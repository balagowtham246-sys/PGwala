import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Clock, HelpCircle, Home, LogOut } from 'lucide-react-native';

import { formatShortReturnDate } from '@/lib/movement-utils';
import { normalizeTimeMeridiemLowercase } from '@/lib/ux-utils';

import type { StudentMovementLog } from './GateLogRowCard';

export type GateDateFilter = 'all' | 'today' | 'week' | 'month';

export interface StudentGateStatusHeaderProps {
  currentStatus: 'IN' | 'OUT';
  onLeave: boolean;
  lastEventTime: string | null;
  lastEventDate: string | null;
  savingMovement: boolean;
  latestLog: StudentMovementLog | null;
  isRunningLate: boolean;
  outNudge: { isOver: boolean; hoursOut: number };
  daysOutThisMonth: number;
  filter: GateDateFilter;
  onSelectFilter: (filter: GateDateFilter) => void;
  onQuickGateAction: () => void;
  onUpdateLeaveDate: () => void;
  onTellOwnerRunningLate: () => void;
}

export function StudentGateStatusHeader({
  currentStatus,
  onLeave,
  lastEventTime,
  lastEventDate,
  savingMovement,
  latestLog,
  isRunningLate,
  outNudge,
  daysOutThisMonth,
  filter,
  onSelectFilter,
  onQuickGateAction,
  onUpdateLeaveDate,
  onTellOwnerRunningLate,
}: StudentGateStatusHeaderProps) {
  return (
    <>
      <View
        style={[
          styles.statusCard,
          currentStatus === 'IN'
            ? styles.statusCardBorderIn
            : currentStatus === 'OUT'
              ? styles.statusCardBorderOut
              : styles.statusCardBorderDefault,
        ]}>
        <View
          style={[
            styles.statusIconWrap,
            currentStatus === 'IN'
              ? styles.statusIconIn
              : currentStatus === 'OUT'
                ? styles.statusIconOut
                : styles.statusIconDefault,
          ]}>
          {currentStatus === 'IN' ? (
            <Home size={22} color="#34D399" />
          ) : currentStatus === 'OUT' ? (
            <LogOut size={22} color="#FCD34D" />
          ) : (
            <HelpCircle size={22} color="#94A3B8" />
          )}
        </View>
        <View style={styles.flexOne}>
          <Text style={styles.statusLabel}>Current Gate Status</Text>
          <Text
            style={[
              styles.statusValue,
              currentStatus === 'IN'
                ? styles.valueIn
                : onLeave
                  ? styles.valueLeave
                  : currentStatus === 'OUT'
                    ? styles.valueOut
                    : styles.valueDefault,
            ]}>
            {currentStatus === 'IN'
              ? 'Checked in'
              : onLeave
                ? `On Leave · Returns ${formatShortReturnDate(latestLog?.expected_return_date)}`
                : currentStatus === 'OUT'
                  ? 'Checked out'
                  : 'No Gate Logs Recorded'}
          </Text>
          {onLeave ? (
            <Text style={styles.leaveSub}>
              Meals & daily meal alerts paused until check-in
            </Text>
          ) : lastEventTime ? (
            <Text style={styles.statusSub}>
              Last recorded: {lastEventDate} at {lastEventTime}
            </Text>
          ) : null}
        </View>
        <View style={styles.actionsCol}>
          <Pressable
            style={[
              styles.gateQuickBtn,
              currentStatus === 'IN'
                ? styles.gateQuickOutBtn
                : styles.gateQuickInBtn,
              savingMovement && styles.disabledBtn,
            ]}
            disabled={savingMovement}
            onPress={onQuickGateAction}>
            {savingMovement ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.gateQuickBtnText}>
                {currentStatus === 'IN' ? 'Going Out' : 'Mark Inside'}
              </Text>
            )}
          </Pressable>
          {onLeave && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Update leave return date"
              disabled={savingMovement}
              style={styles.updateDateBtn}
              onPress={onUpdateLeaveDate}>
              <Text style={styles.updateDateBtnText}>Update Date</Text>
            </Pressable>
          )}
        </View>
      </View>

      {isRunningLate && latestLog && (
        <View style={styles.runningLateBanner}>
          <View style={styles.runningLateHeader}>
            <Clock size={16} color="#B45309" />
            <View style={styles.flexOne}>
              <Text style={styles.runningLateTitle}>Running late</Text>
              <Text style={styles.runningLateSub}>
                Expected return (
                {normalizeTimeMeridiemLowercase(
                  latestLog.expected_return_time || ''
                )}
                ) has passed.
              </Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            style={[
              styles.runningLateBtn,
              savingMovement && styles.disabledBtn,
            ]}
            disabled={savingMovement}
            onPress={onTellOwnerRunningLate}>
            <Text style={styles.runningLateBtnText}>
              Tell the owner I&apos;m running late
            </Text>
          </Pressable>
        </View>
      )}

      {outNudge.isOver && (
        <View style={styles.overHoursBanner}>
          <Text style={styles.overHoursText}>
            You&apos;ve been out for {outNudge.hoursOut}+ hours. Tap &quot;Mark
            Inside&quot; when you&apos;re back at the PG.
          </Text>
        </View>
      )}

      <View style={styles.monthSummaryCard}>
        <Text style={styles.monthSummaryLabel}>This month</Text>
        <Text style={styles.monthSummaryValue}>
          {daysOutThisMonth} {daysOutThisMonth === 1 ? 'day' : 'days'} out
        </Text>
      </View>

      <View style={styles.filterRow}>
        {(
          [
            { key: 'all', label: 'All' },
            { key: 'today', label: 'Today' },
            { key: 'week', label: 'Last 7 Days' },
            { key: 'month', label: 'Last 30 Days' },
          ] as const
        ).map((f) => (
          <Pressable
            key={f.key}
            style={[
              styles.filterBtn,
              filter === f.key && styles.filterBtnActive,
            ]}
            onPress={() => onSelectFilter(f.key)}>
            <Text
              style={[
                styles.filterBtnText,
                filter === f.key && styles.filterBtnTextActive,
              ]}>
              {f.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
  disabledBtn: { opacity: 0.6 },
  actionsCol: { alignItems: 'flex-end', gap: 6 },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    marginBottom: 14,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 4,
      },
      android: { elevation: 2 },
    }),
  },
  statusCardBorderIn: { borderColor: 'rgba(16,185,129,0.38)' },
  statusCardBorderOut: { borderColor: 'rgba(251,191,36,0.4)' },
  statusCardBorderDefault: { borderColor: '#1E293B' },
  statusIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  statusIconIn: { backgroundColor: 'rgba(16,185,129,0.16)' },
  statusIconOut: { backgroundColor: 'rgba(251,191,36,0.16)' },
  statusIconDefault: { backgroundColor: 'rgba(148,163,184,0.16)' },
  statusLabel: { fontSize: 11, color: '#94A3B8', fontWeight: '600' },
  statusValue: { fontSize: 16, fontWeight: '800', marginTop: 2 },
  valueIn: { color: '#34D399' },
  valueLeave: { color: '#C4B5FD' },
  valueOut: { color: '#FCD34D' },
  valueDefault: { color: '#E2E8F0' },
  leaveSub: { fontSize: 12, color: '#DDD6FE', marginTop: 3 },
  statusSub: { fontSize: 12, color: '#CBD5E1', marginTop: 3 },
  gateQuickBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  gateQuickOutBtn: { backgroundColor: '#D97706' },
  gateQuickInBtn: { backgroundColor: '#16A34A' },
  gateQuickBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  updateDateBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(139, 92, 246, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(196, 181, 253, 0.45)',
  },
  updateDateBtnText: { fontSize: 11, fontWeight: '700', color: '#EDE9FE' },
  runningLateBanner: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    gap: 10,
  },
  runningLateHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  runningLateTitle: { fontSize: 13, fontWeight: '800', color: '#92400E' },
  runningLateSub: { fontSize: 12, color: '#B45309', marginTop: 1 },
  runningLateBtn: {
    backgroundColor: '#D97706',
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  runningLateBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  overHoursBanner: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  overHoursText: { fontSize: 12, fontWeight: '600', color: '#92400E' },
  monthSummaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  monthSummaryLabel: { fontSize: 13, fontWeight: '600', color: '#64748B' },
  monthSummaryValue: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  filterRow: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 8,
    padding: 2,
    marginBottom: 16,
  },
  filterBtn: {
    flex: 1,
    paddingVertical: 6,
    alignItems: 'center',
    borderRadius: 6,
  },
  filterBtnActive: { backgroundColor: '#FFFFFF' },
  filterBtnText: { fontSize: 11, color: '#64748B', fontWeight: '600' },
  filterBtnTextActive: { color: '#0F172A', fontWeight: '700' },
});
