import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LogIn, LogOut } from 'lucide-react-native';

import { EmptyState } from '@/components/ui/owner';
import { OwnerTheme } from '@/constants/theme';
import type {
  MovementLogItem,
  MovementResidentRecord,
} from '@/hooks/use-movement';
import { groupLogsByLocalDay } from '@/lib/movement-utils';

function formatEventTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    return d.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return isoString;
  }
}

export interface OwnerRecentGateHistoryCardProps {
  loading: boolean;
  logs: MovementLogItem[];
  residentMap: Map<string, MovementResidentRecord>;
  onOpenFullHistory: () => void;
}

export function OwnerRecentGateHistoryCard({
  loading,
  logs,
  residentMap,
  onOpenFullHistory,
}: OwnerRecentGateHistoryCardProps) {
  return (
    <View>
      <View style={styles.historySectionHeader}>
        <Text style={styles.historySectionTitle}>Recent Event History</Text>
        <Pressable accessibilityRole="button" onPress={onOpenFullHistory}>
          <Text style={styles.viewAllText}>View All ›</Text>
        </Pressable>
      </View>

      <View style={styles.historyCard}>
        {loading ? (
          <View style={styles.loaderWrap}>
            <ActivityIndicator size="small" color={OwnerTheme.colors.primary} />
          </View>
        ) : logs.length === 0 ? (
          <EmptyState
            title="No movement records"
            description="When residents check in or out, records will appear here."
          />
        ) : (
          groupLogsByLocalDay(logs.slice(0, 3)).map((group) => (
            <View key={group.dateKey}>
              <Text style={styles.historyDayLabel}>{group.dateTitle}</Text>
              {group.items.map((item, index) => {
                const resident = residentMap.get(item.resident_id);
                const isEntry = item.direction === 'IN';
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.historyItemRow,
                      index === group.items.length - 1 && styles.lastRow,
                    ]}>
                    <View
                      style={[
                        styles.historyItemIcon,
                        {
                          backgroundColor: isEntry
                            ? OwnerTheme.colors.successLight
                            : OwnerTheme.colors.warningLight,
                        },
                      ]}>
                      {isEntry ? (
                        <LogIn size={15} color={OwnerTheme.colors.success} />
                      ) : (
                        <LogOut size={15} color={OwnerTheme.colors.warning} />
                      )}
                    </View>
                    <View style={styles.flexOne}>
                      <Text style={styles.historyItemName}>
                        {resident ? resident.full_name : 'Resident'}{' '}
                        {resident ? `(Room ${resident.room_number})` : ''}
                      </Text>
                      <Text style={styles.historyItemSub}>
                        {isEntry ? 'Checked in' : 'Checked out'}
                        {item.purpose ? ` • ${item.purpose}` : ''}
                      </Text>
                    </View>
                    <Text style={styles.historyItemTime}>
                      {formatEventTime(item.event_time)}
                    </Text>
                  </View>
                );
              })}
            </View>
          ))
        )}
      </View>

      <View style={styles.footerSpacer} />
    </View>
  );
}

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
  loaderWrap: { padding: 16, alignItems: 'center' },
  footerSpacer: { height: 40 },
  historySectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 10,
  },
  historySectionTitle: {
    ...OwnerTheme.typography.sectionHeading,
  },
  viewAllText: {
    fontSize: 13,
    fontWeight: '600',
    color: OwnerTheme.colors.primary,
  },
  historyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: OwnerTheme.radius.card,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  historyDayLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: OwnerTheme.colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    paddingTop: 10,
    paddingBottom: 2,
  },
  historyItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: OwnerTheme.colors.borderLight,
  },
  lastRow: { borderBottomWidth: 0 },
  historyItemIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  historyItemName: {
    fontSize: 14,
    fontWeight: '600',
    color: OwnerTheme.colors.textPrimary,
  },
  historyItemSub: {
    fontSize: 12,
    color: OwnerTheme.colors.textSecondary,
    marginTop: 2,
  },
  historyItemTime: {
    fontSize: 12,
    color: OwnerTheme.colors.textMuted,
  },
});
