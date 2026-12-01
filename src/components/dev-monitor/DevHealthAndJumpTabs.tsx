import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Href, router } from 'expo-router';
import {
  Activity,
  Database,
  ExternalLink,
  RefreshCw,
} from 'lucide-react-native';

import { OwnerTheme } from '@/constants/theme';
import { OfflineQueueItem } from '@/lib/offline-queue';
import { PerfSnapshot } from '@/lib/perf-monitor';

const QUICK_JUMP_GROUPS: {
  title: string;
  routes: { label: string; path: Href; subtitle: string }[];
}[] = [
  {
    title: 'Admin & Onboarding',
    routes: [
      {
        label: 'Create PG Owner',
        path: '/admin-owners',
        subtitle: 'Provision new PG owner login & first PG',
      },
    ],
  },
  {
    title: 'Owner Screens',
    routes: [
      {
        label: 'Owner Home',
        path: '/owner-tabs',
        subtitle: 'Hero dashboard & ops',
      },
      {
        label: 'Billing',
        path: '/billing-management',
        subtitle: 'Rent, EB & receipts',
      },
      {
        label: 'Gate Attendance',
        path: '/resident-in-out',
        subtitle: 'Inside/Outside & Late',
      },
      {
        label: 'Food Menu',
        path: '/food-menu',
        subtitle: 'Daily meals & editor',
      },
      {
        label: 'Maintenance',
        path: '/owner-complaints',
        subtitle: 'Issues & log sheet',
      },
      {
        label: 'Residents Directory',
        path: '/residents-directory',
        subtitle: 'All rooms & dues',
      },
      {
        label: 'Owner Settings',
        path: '/owner-settings',
        subtitle: 'Properties & wardens',
      },
    ],
  },
  {
    title: 'Shared & Utility',
    routes: [
      {
        label: 'Announcements',
        path: '/owner-announcements',
        subtitle: 'Push & WhatsApp notices',
      },
      {
        label: 'Notifications Center',
        path: '/notification-center',
        subtitle: 'All alerts feed',
      },
      {
        label: 'Add Resident',
        path: '/add-resident',
        subtitle: 'Onboarding form',
      },
    ],
  },
];

export interface DevHealthTabProps {
  queryStats: { total: number; stale: number; errored: number };
  perf: PerfSnapshot;
  offlineItems: OfflineQueueItem[];
  onRefresh: () => void;
  onResetPerf: () => void;
  onClearCache: () => void;
  onCopyDiagnostics: () => void;
}

export function DevHealthTab({
  queryStats,
  perf,
  offlineItems,
  onRefresh,
  onResetPerf,
  onClearCache,
  onCopyDiagnostics,
}: DevHealthTabProps) {
  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.healthScrollContent}>
      <View style={styles.healthGrid}>
        <View style={styles.healthStatCard}>
          <Database size={16} color={OwnerTheme.colors.primary} />
          <Text style={styles.healthStatValue}>{queryStats.total}</Text>
          <Text style={styles.healthStatLabel}>Cached Queries</Text>
          <Text style={styles.healthStatSub}>
            {queryStats.stale} stale · {queryStats.errored} error
          </Text>
        </View>
        <View style={styles.healthStatCard}>
          <Activity size={16} color="#10B981" />
          <Text style={styles.healthStatValue}>
            {perf.totals.completedTraces}
          </Text>
          <Text style={styles.healthStatLabel}>Perf Traces</Text>
          <Text style={styles.healthStatSub}>
            {perf.totals.totalRoundTrips} round trips
          </Text>
        </View>
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>
            Offline Queue ({offlineItems.length})
          </Text>
          <Pressable
            hitSlop={8}
            onPress={onRefresh}
            style={styles.inlineRefreshBtn}>
            <RefreshCw size={13} color={OwnerTheme.colors.primary} />
            <Text style={styles.inlineRefreshText}>Refresh</Text>
          </Pressable>
        </View>
        {offlineItems.length === 0 ? (
          <Text style={styles.mutedBody}>
            All offline mutations synced. Queue is empty.
          </Text>
        ) : (
          offlineItems.map((item) => (
            <View key={item.id} style={styles.traceRow}>
              <Text style={styles.traceLabel} numberOfLines={1}>
                {item.operation}
              </Text>
              <Text style={styles.traceMeta}>
                {item.attempts}/{item.maxAttempts} tries
              </Text>
            </View>
          ))
        )}
      </View>

      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Recent Traces (Latest 8)</Text>
        {perf.traces.length === 0 ? (
          <Text style={styles.mutedBody}>
            No traces recorded yet. Navigate across screens to capture timings.
          </Text>
        ) : (
          perf.traces
            .slice(-8)
            .reverse()
            .map((t, idx) => (
              <View key={`${t.label}-${idx}`} style={styles.traceRow}>
                <Text style={styles.traceLabel} numberOfLines={1}>
                  {t.label}
                </Text>
                <Text style={styles.traceMeta}>
                  {t.durationMs ?? 0}ms · {t.networkRoundTrips} req
                </Text>
              </View>
            ))
        )}
      </View>

      <View style={styles.healthActionsRow}>
        <Pressable style={styles.secondaryActionBtn} onPress={onResetPerf}>
          <Text style={styles.secondaryActionText}>Reset Perf</Text>
        </Pressable>
        <Pressable style={styles.secondaryActionBtn} onPress={onClearCache}>
          <Text style={styles.secondaryActionText}>Clear Cache</Text>
        </Pressable>
        <Pressable style={styles.primaryActionBtn} onPress={onCopyDiagnostics}>
          <Text style={styles.primaryActionText}>Copy Report</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

export function DevJumpTab() {
  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.jumpScrollContent}>
      {QUICK_JUMP_GROUPS.map((group) => (
        <View key={group.title} style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>{group.title}</Text>
          <View style={styles.jumpList}>
            {group.routes.map((route) => (
              <Pressable
                key={String(route.path)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.jumpRow,
                  pressed && styles.pressedOpacity,
                ]}
                onPress={() => router.push(route.path)}>
                <View style={styles.flexOne}>
                  <Text style={styles.jumpTitle}>{route.label}</Text>
                  <Text style={styles.jumpSub}>{route.subtitle}</Text>
                </View>
                <ExternalLink size={15} color="#64748B" />
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  healthScrollContent: {
    paddingBottom: 36,
    gap: 12,
  },
  jumpScrollContent: {
    paddingBottom: 36,
    gap: 14,
  },
  jumpList: {
    gap: 8,
    marginTop: 8,
  },
  pressedOpacity: {
    opacity: 0.7,
  },
  healthGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  healthStatCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
  },
  healthStatValue: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 6,
  },
  healthStatLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
    marginTop: 2,
  },
  healthStatSub: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  inlineRefreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  inlineRefreshText: {
    fontSize: 12,
    fontWeight: '600',
    color: OwnerTheme.colors.primary,
  },
  mutedBody: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 4,
  },
  traceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 7,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 8,
  },
  traceLabel: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    color: '#334155',
  },
  traceMeta: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  healthActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryActionBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
  },
  secondaryActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  primaryActionBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: '#0F172A',
    alignItems: 'center',
  },
  primaryActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  jumpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  jumpTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  jumpSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
});
