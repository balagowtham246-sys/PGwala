import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Href, router, useLocalSearchParams } from 'expo-router';
import { Search, X } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';

import { GateHistoryModal } from '@/components/student-gate/GateHistoryModal';
import { OwnerGateResidentCard } from '@/components/student-gate/OwnerGateResidentCard';
import { OwnerRecentGateHistoryCard } from '@/components/student-gate/OwnerRecentGateHistoryCard';
import { RoleBottomNav } from '@/components/ui/bottom-nav';
import { CalendarDatePickerModal } from '@/components/ui/calendar-date-picker-modal';
import { DarkSlateHeroCard } from '@/components/ui/dark-slate-hero-card';
import {
  EmptyState,
  ErrorState,
  OwnerHeader,
  SegmentedFilter,
} from '@/components/ui/owner';
import { OwnerTheme } from '@/constants/theme';
import { useAuth } from '@/context/auth-context';
import { useProperty } from '@/context/property-context';
import { useToast } from '@/context/toast-context';
import {
  MovementLogItem,
  MovementResidentRecord,
  useOwnerMovementQuery,
} from '@/hooks/use-movement';
import { buildWhatsAppReminderUrl } from '@/lib/billing-utils';
import {
  formatShortReturnDate,
  isLateReturn,
  isOnMultiDayLeave,
} from '@/lib/movement-utils';
import { queryKeys } from '@/lib/query-keys';
import { broadcastPropertySync } from '@/lib/realtime-sync';
import { supabase } from '@/lib/supabase';
import { addDaysToIsoDate, formatLocalIsoDate } from '@/lib/ux-utils';

export type ResidentStatus = 'IN' | 'OUT';
export type ResidentRecord = MovementResidentRecord;
export type MovementLogRecord = MovementLogItem;

type FilterTab = 'ALL' | 'OUT' | 'ON_LEAVE' | 'IN' | 'LATE';

export default function StudentInOutScreen() {
  const { user } = useAuth();
  const { selectedProperty, selectedPropertyId } = useProperty();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ residentId?: string | string[] }>();
  const rawParamResidentId = Array.isArray(params.residentId)
    ? params.residentId[0]
    : params.residentId;
  const paramResidentId = rawParamResidentId?.trim() || null;

  const userId = user?.id;
  const activeSelectedPropertyId = selectedPropertyId;
  const activeSelectedPropertyName = selectedProperty?.name;

  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [togglingResidentId, setTogglingResidentId] = useState<string | null>(
    null
  );
  const [leaveTargetResident, setLeaveTargetResident] =
    useState<MovementResidentRecord | null>(null);
  const [clearedResidentId, setClearedResidentId] = useState<string | null>(
    null
  );

  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [fullHistoryVisible, setFullHistoryVisible] = useState(false);
  const [historyDirectionFilter, setHistoryDirectionFilter] = useState<
    'ALL' | 'IN' | 'OUT'
  >('ALL');
  const [historyDateFilter, setHistoryDateFilter] = useState<
    'ALL' | 'TODAY' | 'WEEK'
  >('ALL');

  useEffect(() => {
    if (paramResidentId) return;
    const timer = setTimeout(() => setClearedResidentId(null), 0);
    return () => clearTimeout(timer);
  }, [paramResidentId]);

  const activeResidentFilterId =
    paramResidentId && paramResidentId !== clearedResidentId
      ? paramResidentId
      : null;

  const handleClearResidentFilter = () => {
    setClearedResidentId(paramResidentId);
    try {
      router.setParams({ residentId: undefined });
    } catch {
      // Non-fatal in pager context
    }
  };

  const handleOpenProfile = useCallback((residentId: string) => {
    router.push({
      pathname: '/resident-profile',
      params: { id: residentId },
    } as Href);
  }, []);

  const handleOwnerMarkLeave = useCallback(
    async (resident: MovementResidentRecord, returnDateIso: string) => {
      if (!userId || togglingResidentId) return;
      setTogglingResidentId(resident.id);
      try {
        const { error } = await supabase.from('movement_logs').insert({
          property_id: resident.property_id,
          resident_id: resident.id,
          direction: 'OUT',
          purpose: 'Home Visit',
          expected_return_time: `Returns ${formatShortReturnDate(returnDateIso)}`,
          expected_return_date: returnDateIso,
          food_required: false,
          note: 'Marked on leave by owner',
          recorded_by: userId,
        });
        if (error) throw error;
        broadcastPropertySync('movement', resident.property_id);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.movement.all }),
          queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
          queryClient.invalidateQueries({ queryKey: queryKeys.residents.all }),
        ]);
        showToast(
          `${resident.full_name} marked On Leave until ${formatShortReturnDate(returnDateIso)}.`
        );
      } catch (err) {
        Alert.alert(
          'Update Failed',
          err instanceof Error
            ? err.message
            : 'Could not mark resident on leave.'
        );
      } finally {
        setTogglingResidentId(null);
      }
    },
    [queryClient, showToast, togglingResidentId, userId]
  );

  const handleOwnerMarkInside = useCallback(
    async (resident: MovementResidentRecord) => {
      if (!userId || togglingResidentId) return;
      setTogglingResidentId(resident.id);
      try {
        const { error } = await supabase.from('movement_logs').insert({
          property_id: resident.property_id,
          resident_id: resident.id,
          direction: 'IN',
          food_required: true,
          note: 'Updated by owner',
          recorded_by: userId,
        });
        if (error) throw error;
        broadcastPropertySync('movement', resident.property_id);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.movement.all }),
          queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
        ]);
        showToast(`${resident.full_name} marked Inside PG.`);
      } catch (err) {
        Alert.alert(
          'Update Failed',
          err instanceof Error
            ? err.message
            : 'Could not update gate status.'
        );
      } finally {
        setTogglingResidentId(null);
      }
    },
    [queryClient, showToast, togglingResidentId, userId]
  );

  const movementQuery = useOwnerMovementQuery({
    userId,
    selectedPropertyId: activeSelectedPropertyId,
    selectedPropertyName: activeSelectedPropertyName,
  });

  const snapshot = movementQuery.data;
  const loading = movementQuery.isPending && !snapshot;
  const propertyName =
    snapshot?.propertyName ?? activeSelectedPropertyName ?? 'My PG';
  const residents = useMemo(
    () => snapshot?.activeResidents ?? [],
    [snapshot?.activeResidents]
  );
  const allResidents = useMemo(
    () => snapshot?.allResidents ?? [],
    [snapshot?.allResidents]
  );
  const logs = useMemo(() => snapshot?.logs ?? [], [snapshot?.logs]);
  const errorMessage = movementQuery.isError
    ? movementQuery.error.message
    : null;
  const referenceTimeMs = snapshot?.fetchedAtMs ?? 0;

  const handleRefresh = async () => {
    setManualRefreshing(true);
    try {
      await movementQuery.refetch();
    } finally {
      setManualRefreshing(false);
    }
  };

  const latestLogByResident = useMemo(() => {
    const map = new Map<string, MovementLogRecord>();
    for (const l of logs) {
      if (!map.has(l.resident_id)) map.set(l.resident_id, l);
    }
    return map;
  }, [logs]);

  const getLatestResidentLog = useCallback(
    (residentId: string) => latestLogByResident.get(residentId),
    [latestLogByResident]
  );

  const getResidentCurrentStatus = useCallback(
    (residentId: string): ResidentStatus =>
      latestLogByResident.get(residentId)?.direction ?? 'IN',
    [latestLogByResident]
  );

  const { counts, outsideMealsCount, lateReturnCount } = useMemo(() => {
    let inside = 0;
    let outsideDay = 0;
    let onLeave = 0;
    let outsideMeals = 0;
    let late = 0;

    for (const r of residents) {
      const status = getResidentCurrentStatus(r.id);
      if (status === 'IN') {
        inside += 1;
      } else {
        const latest = getLatestResidentLog(r.id);
        const residentOnLeave = isOnMultiDayLeave(latest);
        if (residentOnLeave) {
          onLeave += 1;
        } else {
          outsideDay += 1;
          if (latest?.food_required) outsideMeals += 1;
        }
        if (
          latest &&
          isLateReturn(
            latest.expected_return_time,
            undefined,
            latest.expected_return_date
          )
        ) {
          late += 1;
        }
      }
    }

    return {
      counts: { inside, outsideDay, onLeave, outside: outsideDay + onLeave },
      outsideMealsCount: outsideMeals,
      lateReturnCount: late,
    };
  }, [residents, getResidentCurrentStatus, getLatestResidentLog]);

  const mealsRequiredCount = counts.inside + outsideMealsCount;
  const effectiveTab: FilterTab =
    activeTab === 'LATE' && lateReturnCount === 0
      ? 'ALL'
      : activeTab === 'ON_LEAVE' && counts.onLeave === 0
        ? 'ALL'
        : activeTab;

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredResidents = useMemo(
    () =>
      residents.filter((r) => {
        if (activeResidentFilterId && r.id !== activeResidentFilterId) return false;
        const status = getResidentCurrentStatus(r.id);
        const latest = getLatestResidentLog(r.id);
        const residentOnLeave = isOnMultiDayLeave(latest);
        if (effectiveTab === 'OUT' && (status !== 'OUT' || residentOnLeave)) return false;
        if (effectiveTab === 'ON_LEAVE' && !residentOnLeave) return false;
        if (effectiveTab === 'IN' && status !== 'IN') return false;
        if (effectiveTab === 'LATE') {
          if (
            status !== 'OUT' ||
            !latest ||
            !isLateReturn(
              latest.expected_return_time,
              undefined,
              latest.expected_return_date
            )
          ) {
            return false;
          }
        }
        if (normalizedSearch) {
          return (
            r.full_name.toLowerCase().includes(normalizedSearch) ||
            r.room_number.toLowerCase().includes(normalizedSearch)
          );
        }
        return true;
      }),
    [
      residents,
      activeResidentFilterId,
      effectiveTab,
      normalizedSearch,
      getResidentCurrentStatus,
      getLatestResidentLog,
    ]
  );

  const handleWhatsAppCheckIn = useCallback(
    (
      resident: MovementResidentRecord,
      isLate: boolean,
      expectedReturn?: string | null
    ) => {
      const message = isLate
        ? `Hi ${resident.full_name}, this is a quick safety check-in from ${propertyName}. Your expected return time${expectedReturn ? ` (${expectedReturn})` : ''} has passed — please confirm when you will be back at the PG.`
        : `Hi ${resident.full_name}, quick check-in from ${propertyName}. Hope everything is well — please let us know your expected return time.`;
      const waUrl = buildWhatsAppReminderUrl(resident.phone_number, message);
      if (!waUrl) {
        Alert.alert(
          'No Phone Number',
          'This resident does not have a valid phone number on file.'
        );
        return;
      }
      Linking.openURL(waUrl).catch(() => {
        Alert.alert(
          'WhatsApp Unavailable',
          'Could not open WhatsApp on this device.'
        );
      });
    },
    [propertyName]
  );

  const residentMap = useMemo(() => {
    const map = new Map<string, ResidentRecord>();
    for (const r of allResidents) map.set(r.id, r);
    return map;
  }, [allResidents]);

  const filteredResidentName = useMemo(() => {
    if (!activeResidentFilterId) return '';
    return residentMap.get(activeResidentFilterId)?.full_name || 'Resident';
  }, [activeResidentFilterId, residentMap]);

  const scopedLogs = useMemo(
    () =>
      activeResidentFilterId
        ? logs.filter((l) => l.resident_id === activeResidentFilterId)
        : logs,
    [logs, activeResidentFilterId]
  );

  const filteredHistoryLogs = useMemo(() => {
    const today = new Date(referenceTimeMs).toDateString();
    const oneWeekAgo = referenceTimeMs - 7 * 24 * 60 * 60 * 1000;
    return scopedLogs.filter((log) => {
      if (
        historyDirectionFilter !== 'ALL' &&
        log.direction !== historyDirectionFilter
      ) {
        return false;
      }
      if (historyDateFilter === 'TODAY') {
        return new Date(log.event_time).toDateString() === today;
      }
      if (historyDateFilter === 'WEEK') {
        return new Date(log.event_time).getTime() >= oneWeekAgo;
      }
      return true;
    });
  }, [scopedLogs, historyDirectionFilter, historyDateFilter, referenceTimeMs]);

  const renderResidentItem = useCallback(
    ({ item: resident }: { item: MovementResidentRecord }) => (
      <OwnerGateResidentCard
        resident={resident}
        currentStatus={getResidentCurrentStatus(resident.id)}
        latestLog={getLatestResidentLog(resident.id)}
        isToggling={togglingResidentId === resident.id}
        onOpenProfile={handleOpenProfile}
        onMarkLeave={setLeaveTargetResident}
        onMarkInside={(target) => void handleOwnerMarkInside(target)}
        onWhatsAppCheckIn={handleWhatsAppCheckIn}
      />
    ),
    [
      getResidentCurrentStatus,
      getLatestResidentLog,
      togglingResidentId,
      handleOpenProfile,
      handleOwnerMarkInside,
      handleWhatsAppCheckIn,
    ]
  );

  const residentKeyExtractor = useCallback(
    (item: MovementResidentRecord) => item.id,
    []
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <OwnerHeader title="Gate Attendance" subtitle={propertyName} />

      <FlatList
        data={loading ? [] : filteredResidents}
        keyExtractor={residentKeyExtractor}
        renderItem={renderResidentItem}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        ItemSeparatorComponent={() => <View style={styles.listSeparator} />}
        refreshControl={
          <RefreshControl
            refreshing={manualRefreshing}
            onRefresh={handleRefresh}
            colors={[OwnerTheme.colors.primary]}
          />
        }
        ListHeaderComponent={
          <View>
            {errorMessage && (
              <ErrorState
                message={errorMessage}
                onRetry={() => void movementQuery.refetch()}
              />
            )}

            <DarkSlateHeroCard
              eyebrow="LIVE GATE ATTENDANCE"
              title={`${counts.inside} of ${counts.inside + counts.outside} inside PG`}
              subtitle={`${mealsRequiredCount} dinner meals (${counts.inside} in + ${outsideMealsCount} out)${counts.onLeave > 0 ? ` · ${counts.onLeave} on leave` : ''}`}
              badgeLabel={
                lateReturnCount > 0
                  ? `${lateReturnCount} late`
                  : counts.onLeave > 0
                    ? `${counts.onLeave} on leave`
                    : counts.outsideDay > 0
                      ? `${counts.outsideDay} outside`
                      : 'All inside'
              }
              badgeTone={
                lateReturnCount > 0
                  ? 'danger'
                  : counts.outside > 0
                    ? 'warning'
                    : 'success'
              }
              stats={[
                { label: 'Inside', value: counts.inside, tone: 'success' },
                {
                  label: counts.onLeave > 0 ? 'On Leave' : 'Outside',
                  value: counts.onLeave > 0 ? counts.onLeave : counts.outsideDay,
                  tone: counts.outside > 0 ? 'warning' : 'default',
                },
                { label: 'Dinner', value: mealsRequiredCount, tone: 'info' },
              ]}
            />

            {lateReturnCount > 0 && (
              <View style={styles.lateAlertRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    effectiveTab === 'LATE'
                      ? 'Showing late returns, tap to show all'
                      : `Filter ${lateReturnCount} late return${lateReturnCount > 1 ? 's' : ''}`
                  }
                  style={({ pressed }) => [
                    styles.lateChip,
                    effectiveTab === 'LATE' && styles.lateChipActive,
                    pressed && styles.cardPressed,
                  ]}
                  onPress={() =>
                    setActiveTab((prev) => (prev === 'LATE' ? 'ALL' : 'LATE'))
                  }>
                  <Text
                    style={[
                      styles.lateChipText,
                      effectiveTab === 'LATE' && styles.lateChipTextActive,
                    ]}>
                    {lateReturnCount} late return
                    {lateReturnCount > 1 ? 's' : ''} ·{' '}
                    {effectiveTab === 'LATE' ? 'Showing' : 'Tap to filter'}
                  </Text>
                </Pressable>
              </View>
            )}

            {activeResidentFilterId && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Filtered to ${filteredResidentName}. Show all`}
                style={({ pressed }) => [
                  styles.residentFilterBanner,
                  pressed && styles.cardPressed,
                ]}
                onPress={handleClearResidentFilter}>
                <Text style={styles.residentFilterBannerText} numberOfLines={1}>
                  Filtered to {filteredResidentName} ·{' '}
                  <Text style={styles.residentFilterBannerAction}>
                    Show all
                  </Text>
                </Text>
                <X size={15} color={OwnerTheme.colors.primary} />
              </Pressable>
            )}

            <SegmentedFilter
              options={[
                { key: 'ALL', label: 'All', count: residents.length },
                { key: 'OUT', label: 'Outside', count: counts.outsideDay },
                ...(counts.onLeave > 0
                  ? [{ key: 'ON_LEAVE', label: 'On Leave', count: counts.onLeave }]
                  : []),
                { key: 'IN', label: 'Inside', count: counts.inside },
                ...(lateReturnCount > 0
                  ? [{ key: 'LATE', label: 'Late', count: lateReturnCount }]
                  : []),
              ]}
              activeKey={effectiveTab}
              onSelect={(key) => setActiveTab(key as FilterTab)}
              style={styles.segmentedMargin}
            />

            <View style={styles.searchBarWrap}>
              <Search size={16} color={OwnerTheme.colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search by name or room..."
                placeholderTextColor={OwnerTheme.colors.textMuted}
                returnKeyType="search"
                autoCorrect={false}
              />
              {searchQuery.length > 0 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  hitSlop={8}
                  onPress={() => setSearchQuery('')}>
                  <X size={16} color={OwnerTheme.colors.textSecondary} />
                </Pressable>
              )}
            </View>
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator
                size="small"
                color={OwnerTheme.colors.primary}
              />
              <Text style={styles.loadingText}>
                Loading attendance roster...
              </Text>
            </View>
          ) : normalizedSearch ? (
            <EmptyState
              title="No matching residents"
              description={`No residents match "${searchQuery.trim()}".`}
              actionLabel="Clear search"
              onAction={() => setSearchQuery('')}
            />
          ) : activeResidentFilterId ? (
            <EmptyState
              title="No matching resident in this filter"
              description="Switch tabs or show all residents to view the full roster."
              actionLabel="Show all"
              onAction={handleClearResidentFilter}
            />
          ) : (
            <EmptyState
              title="No residents found"
              description={
                effectiveTab === 'LATE'
                  ? 'No residents are currently past their expected return time.'
                  : effectiveTab === 'ON_LEAVE'
                    ? 'No residents are currently on multi-day leave.'
                    : effectiveTab === 'OUT'
                      ? 'No residents are currently marked outside.'
                      : effectiveTab === 'IN'
                        ? 'No residents are currently marked inside.'
                        : 'No active residents registered in this property.'
              }
            />
          )
        }
        ListFooterComponent={
          <OwnerRecentGateHistoryCard
            loading={loading}
            logs={scopedLogs}
            residentMap={residentMap}
            onOpenFullHistory={() => setFullHistoryVisible(true)}
          />
        }
      />

      <GateHistoryModal
        visible={fullHistoryVisible}
        historyDirectionFilter={historyDirectionFilter}
        historyDateFilter={historyDateFilter}
        filteredHistoryLogs={filteredHistoryLogs}
        residentMap={residentMap}
        onSelectDirection={setHistoryDirectionFilter}
        onSelectTimeframe={setHistoryDateFilter}
        onClose={() => setFullHistoryVisible(false)}
      />

      <CalendarDatePickerModal
        visible={Boolean(leaveTargetResident)}
        value={addDaysToIsoDate(formatLocalIsoDate(), 2)}
        title={
          leaveTargetResident
            ? `Return Date · ${leaveTargetResident.full_name}`
            : 'Expected Return Date'
        }
        onSelect={(iso) => {
          const target = leaveTargetResident;
          setLeaveTargetResident(null);
          if (target) void handleOwnerMarkLeave(target, iso);
        }}
        onClose={() => setLeaveTargetResident(null)}
      />

      <RoleBottomNav activeTab="gate" roleOverride="owner" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: OwnerTheme.colors.background,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  listSeparator: { height: 10 },
  segmentedMargin: { marginTop: 14, marginBottom: 10 },
  lateAlertRow: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  lateChip: {
    backgroundColor: '#FEE2E2',
    borderRadius: OwnerTheme.radius.full,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  lateChipActive: {
    backgroundColor: '#DC2626',
    borderColor: '#B91C1C',
  },
  lateChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B91C1C',
  },
  lateChipTextActive: { color: '#FFFFFF' },
  residentFilterBanner: {
    marginTop: 12,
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
  searchBarWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    borderRadius: OwnerTheme.radius.md,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: OwnerTheme.colors.textPrimary,
    paddingVertical: 0,
  },
  cardPressed: { opacity: 0.88 },
  loadingBox: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 8,
    fontSize: 13,
    color: OwnerTheme.colors.textSecondary,
  },
});
