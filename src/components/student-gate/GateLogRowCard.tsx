import React, { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { DoorOpen, LogOut } from 'lucide-react-native';

import {
  normalizeTimeMeridiemLowercase,
  toSentenceCaseStatus,
} from '@/lib/ux-utils';

export interface StudentMovementLog {
  id: string;
  resident_id: string;
  direction: 'IN' | 'OUT';
  event_time: string;
  note: string | null;
  purpose?: string | null;
  expected_return_time?: string | null;
  expected_return_date?: string | null;
  food_required?: boolean;
  recorded_by: string;
}

export function formatGateEventTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    return normalizeTimeMeridiemLowercase(
      d.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
    );
  } catch {
    return normalizeTimeMeridiemLowercase(isoString);
  }
}

export const GateLogRowCard = memo(function GateLogRowCard({
  log,
}: {
  log: StudentMovementLog;
}) {
  const isIn = log.direction === 'IN';
  return (
    <View style={styles.logCard}>
      <View
        style={[
          styles.directionBadge,
          isIn ? styles.badgeIn : styles.badgeOut,
        ]}>
        {isIn ? (
          <DoorOpen size={14} color="#15803D" />
        ) : (
          <LogOut size={14} color="#B45309" />
        )}
        <Text
          style={[
            styles.directionText,
            isIn ? styles.directionTextIn : styles.directionTextOut,
          ]}>
          {toSentenceCaseStatus(isIn ? 'gate_in' : 'gate_out')}
        </Text>
      </View>

      <View style={styles.logDetails}>
        <Text style={styles.logTime}>
          {formatGateEventTime(log.event_time)}
        </Text>
        {log.purpose && (
          <View style={styles.purposeTagRow}>
            <Text style={styles.purposeBadge}>{log.purpose}</Text>
            {log.expected_return_time && (
              <Text style={styles.returnBadge}>
                Return:{' '}
                {normalizeTimeMeridiemLowercase(log.expected_return_time)}
              </Text>
            )}
          </View>
        )}
        {!isIn && typeof log.food_required === 'boolean' && (
          <Text
            style={[
              styles.foodBadge,
              log.food_required ? styles.foodNeeded : styles.foodNotNeeded,
            ]}>
            {log.food_required ? 'Dinner Required' : 'No Dinner Needed'}
          </Text>
        )}
        {log.note && <Text style={styles.logNote}>Note: {log.note}</Text>}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  logCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 6,
  },
  directionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginRight: 12,
    gap: 4,
  },
  badgeIn: { backgroundColor: '#DCFCE7' },
  badgeOut: { backgroundColor: '#FFEDD5' },
  directionText: { fontSize: 11, fontWeight: '800' },
  directionTextIn: { color: '#15803D' },
  directionTextOut: { color: '#C2410C' },
  logDetails: { flex: 1 },
  logTime: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  logNote: { fontSize: 12, color: '#64748B', marginTop: 2 },
  purposeTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  purposeBadge: {
    backgroundColor: '#EFF6FF',
    color: '#1D4ED8',
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  returnBadge: {
    backgroundColor: '#F8FAFC',
    color: '#475569',
    fontSize: 11,
    fontWeight: '600',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  foodBadge: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  foodNeeded: { backgroundColor: '#DCFCE7', color: '#15803D' },
  foodNotNeeded: { backgroundColor: '#FEF3C7', color: '#92400E' },
});
