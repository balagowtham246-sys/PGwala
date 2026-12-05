import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';

import {
  GoingOutModal,
  GoingOutSubmitPayload,
} from '@/components/going-out-modal';
import {
  formatGateEventTime,
  GateLogRowCard,
  StudentMovementLog,
} from '@/components/student-gate/GateLogRowCard';
import {
  GateDateFilter,
  StudentGateStatusHeader,
} from '@/components/student-gate/StudentGateStatusHeader';
import { RoleBottomNav } from '@/components/ui/bottom-nav';
import { OwnerHeader } from '@/components/ui/owner';
import { BottomTabInset } from '@/constants/theme';
import { useAuth } from '@/context/auth-context';
import { useDevPreviewReadOnlyGuard } from '@/context/dev-preview-context';
import { useResident } from '@/context/resident-context';
import { useToast } from '@/context/toast-context';
import {
  useRecordStudentMovementMutation,
  useStudentGateHistoryQuery,
} from '@/hooks/use-movement';
import { buildWhatsAppReminderUrl } from '@/lib/billing-utils';
import { extractErrorMessage } from '@/lib/error-utils';
import { triggerLightHaptic, triggerSuccessHaptic } from '@/lib/haptics';
import {
  countDaysOutThisMonth,
  groupLogsByLocalDay,
  isOnMultiDayLeave,
  isOutOverHours,
} from '@/lib/movement-utils';
import { queryKeys } from '@/lib/query-keys';
import {
  cancelReturnReminderNotification,
  scheduleReturnReminderNotification,
} from '@/lib/return-reminder';
import { formatRoomLabel, resolveExpectedReturnDate } from '@/lib/ux-utils';

interface StudentResident {
  id: string;
  property_id: string;
  full_name: string;
  room_number: string;
  curfew_time?: string | null;
  owner_phone?: string | null;
  owner_name?: string | null;
  property?: { name: string };
}

const ACCIDENTAL_TAP_WINDOW_MS = 5 * 60 * 1000;

function formatDateHeader(isoString: string): string {
  try {
    const d = new Date(isoString);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return isoString.split('T')[0] || isoString;
  }
}

export default function StudentGateHistoryScreen() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const guardReadOnly = useDevPreviewReadOnlyGuard();
  const {
    resident: sharedResident,
    loadingResident,
    refreshResident,
  } = useResident();
  const { showToast } = useToast();
  const userId = user?.id;

  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [fallbackResident, setFallbackResident] =
    useState<StudentResident | null>(null);
  const [filter, setFilter] = useState<GateDateFilter>('all');
  const [goingOutModalVisible, setGoingOutModalVisible] = useState(false);
  const [goingOutModalMode, setGoingOutModalMode] = useState<
    'create' | 'update_leave'
  >('create');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const savingRef = useRef(false);
  const lastErrorAtRef = useRef(0);
  const recordGateToggleRef = useRef<
    ((targetDirection: 'IN' | 'OUT', isUndo?: boolean) => Promise<void>) | null
  >(null);

  const resident = useMemo<StudentResident | null>(() => {
    if (sharedResident) {
      return {
        id: sharedResident.residentId,
        property_id: sharedResident.propertyId,
        full_name: sharedResident.fullName,
        room_number: sharedResident.roomNumber,
        curfew_time: sharedResident.curfewTime,
        owner_phone: sharedResident.ownerPhone,
        owner_name: sharedResident.ownerName,
        property: { name: sharedResident.propertyName },
      };
    }
    return fallbackResident;
  }, [sharedResident, fallbackResident]);

  useEffect(() => {
    if (sharedResident || !userId) return;
    let cancelled = false;
    void refreshResident(false).then((activeRes) => {
      if (!cancelled && activeRes) {
        setFallbackResident({
          id: activeRes.residentId,
          property_id: activeRes.propertyId,
          full_name: activeRes.fullName,
          room_number: activeRes.roomNumber,
          curfew_time: activeRes.curfewTime,
          owner_phone: activeRes.ownerPhone,
          owner_name: activeRes.ownerName,
          property: { name: activeRes.propertyName },
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [sharedResident, userId, refreshResident]);

  const gateQuery = useStudentGateHistoryQuery(resident?.id);
  const movementMutation = useRecordStudentMovementMutation();

  const loading =
    (!resident && Boolean(userId) && loadingResident) ||
    (Boolean(resident?.id) && gateQuery.isLoading && !gateQuery.data);
  const loadingMoreLogs = gateQuery.isFetchingNextPage;
  const savingMovement = movementMutation.isPending;

  const logs = useMemo<StudentMovementLog[]>(() => {
    const pages = gateQuery.data?.pages ?? [];
    const seen = new Set<string>();
    const combined: StudentMovementLog[] = [];
    for (const page of pages) {
      for (const item of page.logs) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          combined.push({
            id: item.id,
            resident_id: item.resident_id,
            direction: item.direction,
            event_time: item.event_time,
            note: item.note,
            purpose: item.purpose,
            expected_return_time: item.expected_return_time,
            expected_return_date: item.expected_return_date ?? null,
            food_required: item.food_required,
            recorded_by: item.recorded_by,
          });
        }
      }
    }
    return combined;
  }, [gateQuery.data?.pages]);

  useEffect(() => {
    if (
      gateQuery.isError &&
      gateQuery.errorUpdatedAt > lastErrorAtRef.current &&
      (!gateQuery.data || manualRefreshing)
    ) {
      lastErrorAtRef.current = gateQuery.errorUpdatedAt;
      Alert.alert(
        'Load Error',
        extractErrorMessage(
          gateQuery.error,
          'Could not load your gate entry and exit history.'
        )
      );
    }
  }, [
    gateQuery.isError,
    gateQuery.error,
    gateQuery.errorUpdatedAt,
    gateQuery.data,
    manualRefreshing,
  ]);

  const refetchGate = gateQuery.refetch;
  const mutateMovement = movementMutation.mutateAsync;

  const loadData = useCallback(async () => {
    if (!userId) return;
    if (!resident) {
      const activeRes = await refreshResident(false);
      if (activeRes) {
        setFallbackResident({
          id: activeRes.residentId,
          property_id: activeRes.propertyId,
          full_name: activeRes.fullName,
          room_number: activeRes.roomNumber,
          curfew_time: activeRes.curfewTime,
          owner_phone: activeRes.ownerPhone,
          owner_name: activeRes.ownerName,
          property: { name: activeRes.propertyName },
        });
      }
      return;
    }
    await refetchGate();
  }, [userId, resident, refreshResident, refetchGate]);

  const loadMoreLogs = () => {
    if (!gateQuery.hasNextPage || gateQuery.isFetchingNextPage) return;
    void gateQuery.fetchNextPage();
  };

  const latestLog = logs.length > 0 ? logs[0] : null;
  const currentStatus = latestLog ? latestLog.direction : 'IN';
  const onLeave = isOnMultiDayLeave(latestLog);
  const lastEventTime = latestLog
    ? formatGateEventTime(latestLog.event_time)
    : null;
  const lastEventDate = latestLog
    ? formatDateHeader(latestLog.event_time)
    : null;
  const outNudge = useMemo(
    () =>
      onLeave
        ? { isOver: false, hoursOut: 0 }
        : isOutOverHours(currentStatus, latestLog?.event_time),
    [onLeave, currentStatus, latestLog?.event_time]
  );
  const daysOutThisMonth = useMemo(() => countDaysOutThisMonth(logs), [logs]);
  const expectedReturnDate =
    currentStatus === 'OUT' && latestLog
      ? resolveExpectedReturnDate(
          latestLog.expected_return_time,
          latestLog.event_time,
          latestLog.expected_return_date
        )
      : null;
  const isRunningLate = Boolean(
    expectedReturnDate && nowMs >= expectedReturnDate.getTime()
  );

  useEffect(() => {
    if (currentStatus !== 'OUT') return;
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, [currentStatus]);

  const recordGateToggle = useCallback(
    async (targetDirection: 'IN' | 'OUT', isUndo: boolean = false) => {
      if (savingRef.current) return;
      savingRef.current = true;
      if (isUndo) triggerLightHaptic();
      else triggerSuccessHaptic();
      try {
        const outcome = await mutateMovement({
          residentId: resident?.id,
          input: {
            direction: targetDirection,
            note: isUndo ? 'Undo previous gate tap' : undefined,
            userId,
          },
        });
        if (targetDirection === 'IN') {
          void cancelReturnReminderNotification();
        }
        if (outcome.queued) {
          showToast('Saved offline — will sync automatically');
          return;
        }
        if (!isUndo) {
          showToast(
            targetDirection === 'IN' ? 'Marked Inside PG' : 'Marked Outside PG',
            {
              actionLabel: 'Undo',
              onAction: () => {
                void recordGateToggleRef.current?.(
                  targetDirection === 'IN' ? 'OUT' : 'IN',
                  true
                );
              },
            }
          );
        }
      } catch (err: unknown) {
        Alert.alert(
          'Update Failed',
          extractErrorMessage(err, 'Could not update gate status.')
        );
      } finally {
        savingRef.current = false;
      }
    },
    [mutateMovement, resident, showToast, userId]
  );

  useEffect(() => {
    recordGateToggleRef.current = recordGateToggle;
    return () => {
      recordGateToggleRef.current = null;
    };
  }, [recordGateToggle]);

  const handleConfirmGoingOut = async (payload: GoingOutSubmitPayload) => {
    if (guardReadOnly('marking going out')) return;
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      const nowIso = new Date().toISOString();
      const outcome = await movementMutation.mutateAsync({
        residentId: resident?.id,
        input: {
          direction: 'OUT',
          purpose: payload.purpose,
          expectedReturnTime: payload.expectedReturnTime || undefined,
          expectedReturnDate: payload.expectedReturnDate ?? undefined,
          foodRequired: payload.foodRequired,
          note: payload.note,
          userId,
        },
      });
      const wasUpdate = goingOutModalMode === 'update_leave';
      setGoingOutModalVisible(false);
      setGoingOutModalMode('create');
      triggerSuccessHaptic();
      void scheduleReturnReminderNotification(
        payload.expectedReturnTime,
        nowIso,
        payload.expectedReturnDate
      );
      if (outcome.queued) {
        showToast('Saved offline — will sync automatically');
        return;
      }
      if (wasUpdate) {
        showToast('Return date updated');
      } else if (payload.expectedReturnDate) {
        showToast('Marked On Leave · Meals paused', {
          actionLabel: 'Undo',
          onAction: () => void recordGateToggleRef.current?.('IN', true),
        });
      } else {
        showToast('Marked Outside PG', {
          actionLabel: 'Undo',
          onAction: () => void recordGateToggleRef.current?.('IN', true),
        });
      }
    } catch (err: unknown) {
      Alert.alert(
        'Update Failed',
        extractErrorMessage(err, 'Could not update gate status.')
      );
    } finally {
      savingRef.current = false;
    }
  };

  const handleTellOwnerRunningLate = useCallback(async () => {
    if (guardReadOnly('late check-in update')) return;
    if (savingRef.current || currentStatus !== 'OUT' || !latestLog) return;
    savingRef.current = true;
    try {
      const outcome = await movementMutation.mutateAsync({
        residentId: resident?.id,
        input: {
          direction: 'OUT',
          purpose: latestLog.purpose || 'Running late',
          expectedReturnTime: 'Running late',
          note: 'Resident running late (expected return passed)',
          userId,
        },
      });

      triggerSuccessHaptic();
      void cancelReturnReminderNotification();

      if (outcome.queued) {
        showToast('Saved offline — will sync automatically');
        return;
      }

      const whatsappUrl = buildWhatsAppReminderUrl(
        resident?.owner_phone ?? null,
        'Hi, I am currently outside the PG and running late. I will update once I return.'
      );
      showToast(
        'Owner notified that you are running late',
        whatsappUrl
          ? {
              actionLabel: 'WhatsApp',
              onAction: () => {
                void Linking.openURL(whatsappUrl).catch(() => {
                  Alert.alert(
                    'WhatsApp Unavailable',
                    'Could not open WhatsApp on this device.'
                  );
                });
              },
            }
          : undefined
      );
    } catch (err: unknown) {
      Alert.alert(
        'Update Failed',
        extractErrorMessage(err, 'Could not notify PG owner.')
      );
    } finally {
      savingRef.current = false;
      void qc.invalidateQueries({ queryKey: queryKeys.movement.all });
    }
  }, [
    currentStatus,
    guardReadOnly,
    latestLog,
    movementMutation,
    resident?.id,
    resident?.owner_phone,
    userId,
    showToast,
    qc,
  ]);

  const handleQuickGateAction = useCallback(() => {
    if (guardReadOnly('gate check-in/out')) return;
    if (currentStatus === 'IN') {
      setGoingOutModalMode('create');
      setGoingOutModalVisible(true);
      return;
    }
    const eventMs = latestLog?.event_time
      ? new Date(latestLog.event_time).getTime()
      : NaN;
    if (
      !onLeave &&
      !Number.isNaN(eventMs) &&
      Date.now() - eventMs < ACCIDENTAL_TAP_WINDOW_MS
    ) {
      Alert.alert(
        'Confirm Check-In',
        'You marked Going Out less than 5 minutes ago. Record check-in anyway?',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Mark Inside', onPress: () => void recordGateToggle('IN') },
        ]
      );
      return;
    }
    void recordGateToggle('IN');
  }, [currentStatus, guardReadOnly, latestLog, onLeave, recordGateToggle]);

  const handleUpdateLeaveDate = useCallback(() => {
    if (guardReadOnly('updating leave return date')) return;
    triggerLightHaptic();
    setGoingOutModalMode('update_leave');
    setGoingOutModalVisible(true);
  }, [guardReadOnly]);

  const filteredLogs = useMemo(() => {
    if (filter === 'all') return logs;
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );
    return logs.filter((log) => {
      const logDate = new Date(log.event_time);
      if (filter === 'today') return logDate >= startOfToday;
      if (filter === 'week') {
        const weekAgo = new Date(startOfToday);
        weekAgo.setDate(weekAgo.getDate() - 7);
        return logDate >= weekAgo;
      }
      if (filter === 'month') {
        const monthAgo = new Date(startOfToday);
        monthAgo.setDate(monthAgo.getDate() - 30);
        return logDate >= monthAgo;
      }
      return true;
    });
  }, [logs, filter]);

  const groupedLogs = useMemo(
    () => groupLogsByLocalDay(filteredLogs),
    [filteredLogs]
  );

  const logSections = useMemo(
    () =>
      loading || !resident
        ? []
        : groupedLogs.map((group) => ({
            dateKey: group.dateKey,
            dateTitle: group.dateTitle,
            data: group.items,
          })),
    [loading, resident, groupedLogs]
  );

  const propertyName = resident?.property?.name || 'PG Accommodation';
  const headerSubtitle = resident?.room_number
    ? `${propertyName} · ${formatRoomLabel(resident.room_number)}`
    : propertyName;

  const listHeader = useMemo(() => {
    if (loading || !resident) return undefined;
    return (
      <StudentGateStatusHeader
        currentStatus={currentStatus}
        onLeave={onLeave}
        lastEventTime={lastEventTime}
        lastEventDate={lastEventDate}
        savingMovement={savingMovement}
        latestLog={latestLog}
        isRunningLate={isRunningLate}
        outNudge={outNudge}
        daysOutThisMonth={daysOutThisMonth}
        filter={filter}
        onSelectFilter={setFilter}
        onQuickGateAction={handleQuickGateAction}
        onUpdateLeaveDate={handleUpdateLeaveDate}
        onTellOwnerRunningLate={() => void handleTellOwnerRunningLate()}
      />
    );
  }, [
    loading,
    resident,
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
    handleQuickGateAction,
    handleUpdateLeaveDate,
    handleTellOwnerRunningLate,
  ]);

  const listEmpty = useMemo(() => {
    if (loading) {
      return (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="small" color="#0284C7" />
          <Text style={styles.loadingText}>Loading gate access logs...</Text>
        </View>
      );
    }
    if (!resident) {
      return (
        <View style={styles.unlinkedCard}>
          <Text style={styles.unlinkedTitle}>Account Not Linked</Text>
          <Text style={styles.unlinkedSub}>
            Your account is not linked to an active PG room record yet.
          </Text>
        </View>
      );
    }
    return (
      <View style={styles.emptyCard}>
        <Text style={styles.emptyTitle}>No Gate Logs</Text>
        <Text style={styles.emptySub}>
          No gate check-in or check-out events found for the selected timeframe.
        </Text>
      </View>
    );
  }, [loading, resident]);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <OwnerHeader
        title="My Gate History"
        subtitle={headerSubtitle}
        showBack
        onBack={() =>
          router.canGoBack()
            ? router.back()
            : router.replace('/resident-dashboard')
        }
      />

      <SectionList
        sections={logSections}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <GateLogRowCard log={item} />}
        renderSectionHeader={({ section }) => (
          <View style={styles.dateHeader}>
            <Text style={styles.dateHeaderTitle}>{section.dateTitle}</Text>
            <Text style={styles.dateHeaderCount}>
              {section.data.length} event{section.data.length === 1 ? '' : 's'}
            </Text>
          </View>
        )}
        renderSectionFooter={() => <View style={styles.sectionSpacer} />}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ListFooterComponent={
          loadingMoreLogs ? (
            <View style={styles.footerLoader}>
              <ActivityIndicator size="small" color="#0284C7" />
            </View>
          ) : undefined
        }
        onEndReached={() => void loadMoreLogs()}
        onEndReachedThreshold={0.4}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        refreshControl={
          <RefreshControl
            refreshing={manualRefreshing}
            onRefresh={() => {
              setManualRefreshing(true);
              void loadData().finally(() => setManualRefreshing(false));
            }}
            colors={['#0284C7']}
          />
        }
      />

      <GoingOutModal
        visible={goingOutModalVisible}
        saving={savingMovement}
        curfewTime={resident?.curfew_time ?? null}
        mode={goingOutModalMode}
        initialReturnDate={latestLog?.expected_return_date ?? null}
        initialPurpose={latestLog?.purpose ?? null}
        onClose={() => {
          setGoingOutModalVisible(false);
          setGoingOutModalMode('create');
        }}
        onConfirm={handleConfirmGoingOut}
      />

      <RoleBottomNav activeTab="gate" roleOverride="student" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: BottomTabInset + 40,
  },
  sectionSpacer: { height: 10 },
  footerLoader: { paddingVertical: 16, alignItems: 'center' },
  loadingBox: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: { fontSize: 13, color: '#64748B', marginTop: 8 },
  unlinkedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  unlinkedTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  unlinkedSub: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 4,
    textAlign: 'center',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: '#475569' },
  emptySub: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 4,
  },
  dateHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginBottom: 6,
  },
  dateHeaderTitle: { fontSize: 12, fontWeight: '700', color: '#334155' },
  dateHeaderCount: { fontSize: 11, color: '#64748B' },
});
