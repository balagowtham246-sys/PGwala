import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RealtimeChannel } from '@supabase/supabase-js';
import * as Notifications from 'expo-notifications';

import { useDevPreviewReadOnlyGuard } from '@/context/dev-preview-context';
import { useToast } from '@/context/toast-context';
import { broadcastPropertySync } from '@/lib/realtime-sync';
import { supabase } from '@/lib/supabase';
import {
  CYCLE_DURATION_MINUTES,
  fetchWashingMachineStatus,
  formatCountdown,
  getRemainingWashSeconds,
  isWashingMachineConflictError,
  releaseWashingMachineUnit,
  requestWashingMachineAccess,
  startWashingMachineUnit,
  WashingMachineRequestStatus,
  WashingMachineUnitData,
} from '@/services/washing-machine.service';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

let wmChannelSequence = 0;

interface QueueStoragePayload {
  joined: boolean;
  notifId: string | null;
}

interface QueueState extends QueueStoragePayload {
  propertyId: string | null;
}

const getQueueStorageKey = (propertyId: string) =>
  `@pgwala_wm_queue:${propertyId}`;

const getMyWashTimerKey = (propertyId: string) =>
  `@pgwala_wm_my_timer:${propertyId}`;

async function cancelMyWashCompletionNotification(
  propertyId: string
): Promise<void> {
  try {
    const existingId = await AsyncStorage.getItem(getMyWashTimerKey(propertyId));
    if (existingId) {
      if (Platform.OS !== 'web') {
        await Notifications.cancelScheduledNotificationAsync(existingId).catch(
          () => {}
        );
      }
      await AsyncStorage.removeItem(getMyWashTimerKey(propertyId));
    }
  } catch {
    // Non-fatal
  }
}

async function scheduleMyWashCompletionNotification(
  propertyId: string,
  machineName: string
): Promise<boolean> {
  await cancelMyWashCompletionNotification(propertyId);
  if (Platform.OS === 'web') return false;
  try {
    const existing = await Notifications.getPermissionsAsync();
    let granted = existing.granted || existing.status === 'granted';
    if (!granted && existing.canAskAgain !== false) {
      const req = await Notifications.requestPermissionsAsync();
      granted = req.granted || req.status === 'granted';
    }
    if (!granted) return false;
    const notifId = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Laundry cycle complete!',
        body: `Your wash in ${machineName} is done. Please collect your clothes and mark the machine free.`,
        sound: true,
        data: { type: 'washing_machine' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: CYCLE_DURATION_MINUTES * 60,
        repeats: false,
      },
    });
    await AsyncStorage.setItem(getMyWashTimerKey(propertyId), notifId);
    return true;
  } catch {
    return false;
  }
}

export interface UseWashingMachineControllerParams {
  propertyId: string | null;
  userRole: 'owner' | 'student';
  currentResidentId?: string | null;
}

export function useWashingMachineController({
  propertyId,
  userRole,
  currentResidentId,
}: UseWashingMachineControllerParams) {
  const { showToast } = useToast();
  const guardReadOnly = useDevPreviewReadOnlyGuard();
  const [machines, setMachines] = useState<WashingMachineUnitData[]>([]);
  const [residentEnabled, setResidentEnabled] = useState(true);
  const [requestStatus, setRequestStatus] =
    useState<WashingMachineRequestStatus>('none');
  const [requestingAccess, setRequestingAccess] = useState(false);

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionUnitId, setActionUnitId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [notifyMap, setNotifyMap] = useState<Record<string, string>>({});
  const [queueState, setQueueState] = useState<QueueState>({
    propertyId: null,
    joined: false,
    notifId: null,
  });
  const [queueHydratedPropertyId, setQueueHydratedPropertyId] = useState<
    string | null
  >(null);
  const [queueActionLoading, setQueueActionLoading] = useState(false);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const isMountedRef = useRef(true);
  const actionLockRef = useRef(false);
  const queueActionLockRef = useRef(false);

  const activeMachines = machines.filter((m) => m.is_active);
  const freeMachines = activeMachines.filter((m) => m.status === 'free');
  const inUseMachines = activeMachines.filter((m) => m.status === 'in_use');
  const myOccupiedMachine = machines.find(
    (m) => currentResidentId && m.current_resident_id === currentResidentId
  );
  const isUserWashing = Boolean(myOccupiedMachine);
  const hasFree = freeMachines.length > 0;
  const freeCount = freeMachines.length;
  const firstFreeMachineName =
    freeMachines[0]?.machine_name || 'A washing machine';
  const inQueue = Boolean(
    propertyId && queueState.propertyId === propertyId && queueState.joined
  );
  const queueEligible =
    userRole === 'student' &&
    !isUserWashing &&
    residentEnabled &&
    activeMachines.length > 0 &&
    freeCount === 0;
  const anyInUse = machines.some((m) => m.status === 'in_use');

  useEffect(() => {
    if (!propertyId) return;
    let cancelled = false;

    void (async () => {
      let parsed: QueueStoragePayload | null = null;
      try {
        const raw = await AsyncStorage.getItem(getQueueStorageKey(propertyId));
        if (raw) {
          parsed = JSON.parse(raw) as QueueStoragePayload;
        }
      } catch {
        // Ignore AsyncStorage read errors
      }
      if (cancelled || !isMountedRef.current) return;
      setQueueState((prev) =>
        prev.propertyId === propertyId && prev.joined
          ? prev
          : {
              propertyId,
              joined: Boolean(parsed?.joined),
              notifId: parsed?.notifId ?? null,
            }
      );
      setQueueHydratedPropertyId(propertyId);
    })();

    return () => {
      cancelled = true;
    };
  }, [propertyId]);

  useEffect(() => {
    if (!propertyId || loading || queueHydratedPropertyId !== propertyId) {
      return;
    }
    if (!inQueue || activeMachines.length === 0) return;

    const hasFreeMachine = freeCount > 0;
    if (!hasFreeMachine && !isUserWashing && residentEnabled) return;

    const notifIdToCancel = queueState.notifId;
    const shouldNotifyFree = hasFreeMachine && !isUserWashing && residentEnabled;

    const timer = setTimeout(() => {
      setQueueState({ propertyId, joined: false, notifId: null });
      void AsyncStorage.removeItem(getQueueStorageKey(propertyId)).catch(
        () => {}
      );

      if (
        notifIdToCancel &&
        notifIdToCancel !== 'in_app_only' &&
        Platform.OS !== 'web'
      ) {
        void Notifications.cancelScheduledNotificationAsync(
          notifIdToCancel
        ).catch(() => {});
      }

      if (shouldNotifyFree) {
        showToast('A washing machine is now free!');
        if (Platform.OS !== 'web') {
          void (async () => {
            try {
              const { status } = await Notifications.getPermissionsAsync();
              if (status === 'granted') {
                await Notifications.scheduleNotificationAsync({
                  content: {
                    title: 'A washing machine is now free!',
                    body: `${firstFreeMachineName} is free to start your wash.`,
                    sound: true,
                    data: { type: 'washing_machine' },
                  },
                  trigger: null,
                });
              }
            } catch {
              // Non-fatal
            }
          })();
        }
      }
    }, 0);

    return () => clearTimeout(timer);
  }, [
    propertyId,
    loading,
    queueHydratedPropertyId,
    inQueue,
    activeMachines.length,
    freeCount,
    firstFreeMachineName,
    isUserWashing,
    residentEnabled,
    queueState.notifId,
    showToast,
  ]);

  useEffect(() => {
    if (!anyInUse) return;
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, [anyInUse]);

  useEffect(() => {
    const notifiedIds = Object.keys(notifyMap);
    if (notifiedIds.length === 0) return;

    const freedUnits = machines.filter(
      (unit) => unit.status === 'free' && Boolean(notifyMap[unit.id])
    );
    if (freedUnits.length === 0) return;

    const timer = setTimeout(() => {
      for (const unit of freedUnits) {
        const notifId = notifyMap[unit.id];
        if (notifId && notifId !== 'in_app_only') {
          Notifications.cancelScheduledNotificationAsync(notifId).catch(
            () => {}
          );
        }
        showToast(`${unit.machine_name} is now free to use`);
      }
      setNotifyMap((prev) => {
        const next = { ...prev };
        for (const unit of freedUnits) delete next[unit.id];
        return next;
      });
    }, 0);

    return () => clearTimeout(timer);
  }, [machines, notifyMap, showToast]);

  const handleToggleNotify = async (unit: WashingMachineUnitData) => {
    if (guardReadOnly('washing machine reminder')) return;
    const existingId = notifyMap[unit.id];
    if (existingId) {
      if (existingId !== 'in_app_only') {
        await Notifications.cancelScheduledNotificationAsync(existingId).catch(
          () => {}
        );
      }
      setNotifyMap((prev) => {
        const next = { ...prev };
        delete next[unit.id];
        return next;
      });
      return;
    }

    const triggerSeconds = Math.max(10, getRemainingWashSeconds(unit.started_at));
    try {
      const { status } = await Notifications.getPermissionsAsync();
      let finalStatus = status;
      if (status !== 'granted') {
        const req = await Notifications.requestPermissionsAsync();
        finalStatus = req.status;
      }

      if (finalStatus === 'granted') {
        const notifId = await Notifications.scheduleNotificationAsync({
          content: {
            title: `${unit.machine_name} is likely free`,
            body: 'The 45-minute wash cycle should be done now.',
            data: { type: 'washing_machine' },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
            seconds: triggerSeconds,
            repeats: false,
          },
        });
        setNotifyMap((prev) => ({ ...prev, [unit.id]: notifId }));
        return;
      }
    } catch {
      // Fallback to in-app Realtime alert
    }

    setNotifyMap((prev) => ({ ...prev, [unit.id]: 'in_app_only' }));
    showToast(`In-app reminder set for ${unit.machine_name}`);
  };

  const fetchStatus = useCallback(
    async (isInitial = false) => {
      if (!propertyId) {
        if (isMountedRef.current) setLoading(false);
        return;
      }

      if (isInitial && isMountedRef.current) setLoading(true);
      setErrorMessage(null);

      try {
        const result = await fetchWashingMachineStatus(propertyId, userRole);
        if (!result.ok) throw new Error(result.error.message);

        if (isMountedRef.current && result.data.machines !== null) {
          setMachines(result.data.machines);
          if (userRole === 'student') {
            if (typeof result.data.residentEnabled === 'boolean') {
              setResidentEnabled(result.data.residentEnabled);
            }
            if (result.data.requestStatus) {
              setRequestStatus(result.data.requestStatus);
            }
          }
        }
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : 'Could not load washing machine status.';
        console.warn('[WashingMachine] Fetch error:', message);
        if (isMountedRef.current) setErrorMessage(message);
      } finally {
        if (isMountedRef.current) setLoading(false);
      }
    },
    [propertyId, userRole]
  );

  const [isAppActive, setIsAppActive] = useState(
    AppState.currentState === 'active'
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      setIsAppActive(nextState === 'active');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    let isEffectActive = true;

    if (!propertyId) {
      return () => {
        isMountedRef.current = false;
        isEffectActive = false;
      };
    }

    const initialFetchTimer = setTimeout(() => {
      if (isEffectActive && isMountedRef.current) void fetchStatus(true);
    }, 0);

    if (channelRef.current) {
      const oldChannel = channelRef.current;
      channelRef.current = null;
      void supabase.removeChannel(oldChannel);
    }

    if (!isAppActive) {
      return () => {
        clearTimeout(initialFetchTimer);
        isMountedRef.current = false;
        isEffectActive = false;
      };
    }

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRealtimeRefetch = () => {
      if (!isEffectActive || !isMountedRef.current) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (isEffectActive && isMountedRef.current) void fetchStatus(false);
      }, 300);
    };

    wmChannelSequence += 1;
    const channelName = `wm_status_${propertyId}_${wmChannelSequence}`;

    let channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'washing_machines',
          filter: `property_id=eq.${propertyId}`,
        },
        scheduleRealtimeRefetch
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'washing_machine_requests',
          filter: `property_id=eq.${propertyId}`,
        },
        scheduleRealtimeRefetch
      );

    if (userRole === 'student' && currentResidentId) {
      channel = channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'resident_opt_ins',
          filter: `resident_id=eq.${currentResidentId}`,
        },
        scheduleRealtimeRefetch
      );
    }

    channel = channel.subscribe((status) => {
      if (isEffectActive && isMountedRef.current) {
        setIsSubscribed(status === 'SUBSCRIBED');
      }
    });

    channelRef.current = channel;

    return () => {
      clearTimeout(initialFetchTimer);
      if (debounceTimer) clearTimeout(debounceTimer);
      isMountedRef.current = false;
      isEffectActive = false;
      setIsSubscribed(false);
      if (channelRef.current === channel) channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [propertyId, userRole, currentResidentId, isAppActive, fetchStatus]);

  const handleRequestAccess = async () => {
    if (guardReadOnly('requesting washing machine access')) return;
    if (!propertyId || requestingAccess) return;
    try {
      setRequestingAccess(true);
      const result = await requestWashingMachineAccess(propertyId);
      if (!result.ok) throw new Error(result.error.message);
      setRequestStatus('pending');
      showToast('Access request sent to PG owner');
    } catch (err: unknown) {
      Alert.alert(
        'Request Failed',
        err instanceof Error ? err.message : 'Could not submit request.'
      );
    } finally {
      setRequestingAccess(false);
    }
  };

  const handleStartUsing = async (targetMachineId?: string) => {
    if (guardReadOnly('starting a washing machine')) return;
    if (!propertyId || actionLoading || actionLockRef.current) return;

    if (userRole === 'student' && currentResidentId) {
      const activeUnit = machines.find(
        (m) => m.current_resident_id === currentResidentId && m.status === 'in_use'
      );
      if (activeUnit) {
        showToast(
          `You are already using ${activeUnit.machine_name}. Mark it free first.`
        );
        return;
      }
    }

    if (userRole === 'student' && !residentEnabled) {
      Alert.alert(
        'Access Required',
        'Washing machine access is not enabled for your account. Please request access from the owner.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Request Access', onPress: handleRequestAccess },
        ]
      );
      return;
    }

    actionLockRef.current = true;
    try {
      setActionLoading(true);
      if (targetMachineId) setActionUnitId(targetMachineId);
      setErrorMessage(null);

      const result = await startWashingMachineUnit(propertyId, targetMachineId);
      if (!result.ok) {
        if (isWashingMachineConflictError(result.error)) {
          showToast(
            result.error.message ||
              'Machine was just booked by another resident — refreshing status'
          );
          await fetchStatus(false);
          return;
        }
        throw new Error(result.error.message);
      }

      if (result.data.status === 'not_enabled') {
        setResidentEnabled(false);
        Alert.alert('Access Not Enabled', result.data.errorMessage);
        return;
      }

      broadcastPropertySync('washingMachine', propertyId);
      await fetchStatus(false);
      const resolvedMachineName = result.data.machineName || 'selected machine';
      const alarmScheduled =
        userRole === 'student'
          ? await scheduleMyWashCompletionNotification(
              propertyId,
              resolvedMachineName
            )
          : false;
      if (result.data.usedLegacyFallback) {
        showToast(
          alarmScheduled
            ? `Wash started · ${CYCLE_DURATION_MINUTES}m completion alarm set`
            : 'Wash started — mark machine free when done'
        );
      } else {
        showToast(
          alarmScheduled
            ? `Wash started on ${resolvedMachineName} · ${CYCLE_DURATION_MINUTES}m alarm set`
            : `Wash started on ${resolvedMachineName}`
        );
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Washing machine could not be started.';
      console.warn('[WashingMachine] Start error:', msg);
      if (isWashingMachineConflictError({ message: msg })) {
        showToast(msg);
      } else {
        Alert.alert('Could Not Start', msg);
      }
      await fetchStatus(false);
    } finally {
      actionLockRef.current = false;
      if (isMountedRef.current) {
        setActionLoading(false);
        setActionUnitId(null);
      }
    }
  };

  const handleMarkFree = async (targetMachineId?: string) => {
    if (guardReadOnly('marking a washing machine free')) return;
    if (!propertyId || actionLoading || actionLockRef.current) return;

    Alert.alert(
      'Finish Washing Session',
      'Are you sure your wash is done and the machine is free for others?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Mark Free',
          style: 'default',
          onPress: async () => {
            if (actionLockRef.current) return;
            actionLockRef.current = true;
            try {
              setActionLoading(true);
              if (targetMachineId) setActionUnitId(targetMachineId);
              setErrorMessage(null);

              const result = await releaseWashingMachineUnit(
                propertyId,
                targetMachineId
              );
              if (!result.ok) throw new Error(result.error.message);

              broadcastPropertySync('washingMachine', propertyId);
              await cancelMyWashCompletionNotification(propertyId);
              await fetchStatus(false);
              showToast('Machine marked free for fellow residents');
            } catch (err: unknown) {
              const msg =
                err instanceof Error
                  ? err.message
                  : 'Could not mark machine free.';
              console.warn('[WashingMachine] Release error:', msg);
              Alert.alert('Error', msg);
              await fetchStatus(false);
            } finally {
              actionLockRef.current = false;
              if (isMountedRef.current) {
                setActionLoading(false);
                setActionUnitId(null);
              }
            }
          },
        },
      ]
    );
  };

  const handleJoinQueue = async () => {
    if (guardReadOnly('joining the washing machine queue')) return;
    if (!propertyId || !queueEligible || inQueue || queueActionLockRef.current) {
      return;
    }
    queueActionLockRef.current = true;
    setQueueActionLoading(true);
    try {
      const busyList =
        inUseMachines.length > 0 ? inUseMachines : activeMachines;
      const earliest = busyList.reduce((best, curr) =>
        getRemainingWashSeconds(curr.started_at) <
        getRemainingWashSeconds(best.started_at)
          ? curr
          : best
      );
      const triggerSeconds = Math.max(
        10,
        getRemainingWashSeconds(earliest.started_at)
      );

      let notifId: string | null = null;
      if (Platform.OS !== 'web') {
        try {
          const { status } = await Notifications.getPermissionsAsync();
          let finalStatus = status;
          if (status !== 'granted') {
            const req = await Notifications.requestPermissionsAsync();
            finalStatus = req.status;
          }
          if (finalStatus === 'granted') {
            notifId = await Notifications.scheduleNotificationAsync({
              content: {
                title: `${earliest.machine_name} should be free soon`,
                body: 'The current wash cycle is finishing — check PGwala now.',
                data: { type: 'washing_machine' },
              },
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
                seconds: triggerSeconds,
                repeats: false,
              },
            });
          }
        } catch {
          // Fall back to in-app queue state
        }
      }

      if (!isMountedRef.current) return;
      setQueueState({ propertyId, joined: true, notifId });
      setQueueHydratedPropertyId(propertyId);
      await AsyncStorage.setItem(
        getQueueStorageKey(propertyId),
        JSON.stringify({ joined: true, notifId })
      ).catch(() => {});

      showToast("Joined queue — we'll notify you when a machine is free");
    } finally {
      queueActionLockRef.current = false;
      if (isMountedRef.current) setQueueActionLoading(false);
    }
  };

  const handleLeaveQueue = async () => {
    if (guardReadOnly('leaving the washing machine queue')) return;
    if (!propertyId || !inQueue || queueActionLockRef.current) return;
    queueActionLockRef.current = true;
    setQueueActionLoading(true);
    try {
      const existingNotifId = queueState.notifId;
      if (
        existingNotifId &&
        existingNotifId !== 'in_app_only' &&
        Platform.OS !== 'web'
      ) {
        await Notifications.cancelScheduledNotificationAsync(
          existingNotifId
        ).catch(() => {});
      }

      if (!isMountedRef.current) return;
      setQueueState({ propertyId, joined: false, notifId: null });
      await AsyncStorage.removeItem(getQueueStorageKey(propertyId)).catch(
        () => {}
      );
      showToast('Left washing machine queue');
    } finally {
      queueActionLockRef.current = false;
      if (isMountedRef.current) setQueueActionLoading(false);
    }
  };

  const earliestBusyMachine =
    inUseMachines.length > 0
      ? inUseMachines.reduce((best, curr) =>
          formatCountdown(curr.started_at, nowMs).remainingSeconds <
          formatCountdown(best.started_at, nowMs).remainingSeconds
            ? curr
            : best
        )
      : null;
  const earliestWaitLabel = earliestBusyMachine
    ? formatCountdown(earliestBusyMachine.started_at, nowMs).label
    : null;

  return {
    machines,
    activeMachines,
    freeMachines,
    inUseMachines,
    myOccupiedMachine,
    isUserWashing,
    hasFree,
    residentEnabled,
    requestStatus,
    requestingAccess,
    loading,
    actionLoading,
    actionUnitId,
    errorMessage,
    isSubscribed,
    nowMs,
    notifyMap,
    inQueue,
    queueEligible,
    queueActionLoading,
    earliestWaitLabel,
    fetchStatus,
    handleToggleNotify,
    handleRequestAccess,
    handleStartUsing,
    handleMarkFree,
    handleJoinQueue,
    handleLeaveQueue,
  };
}
