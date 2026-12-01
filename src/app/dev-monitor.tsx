import Constants from 'expo-constants';
import { Copy, ShieldAlert } from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  DevHealthTab,
  DevJumpTab,
} from '@/components/dev-monitor/DevHealthAndJumpTabs';
import {
  DevTasksTab,
  TaskFilter,
} from '@/components/dev-monitor/DevTasksTab';
import { OwnerHeader, SegmentedFilter } from '@/components/ui/owner';
import { OwnerTheme } from '@/constants/theme';
import { useAuth } from '@/context/auth-context';
import { useToast } from '@/context/toast-context';
import {
  createDevTask,
  cycleDevTaskStatus,
  DevTaskArea,
  DevTaskItem,
  DevTaskPriority,
  exportDevTasksToMarkdown,
  getStarterRoadmapTasks,
  isDeveloperAccessAllowed,
  loadDevTasks,
  maskSupabaseUrl,
  saveDevTasks,
} from '@/lib/dev-tasks';
import { getOfflineQueue, OfflineQueueItem } from '@/lib/offline-queue';
import {
  getPerfSnapshot,
  PerfSnapshot,
  resetPerfMonitor,
} from '@/lib/perf-monitor';
import { queryClient } from '@/lib/query-client';

type DevTab = 'TASKS' | 'HEALTH' | 'JUMP';

export default function DevMonitorScreen() {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const allowed = isDeveloperAccessAllowed(user?.email);

  const [activeTab, setActiveTab] = useState<DevTab>('TASKS');
  const [tasks, setTasks] = useState<DevTaskItem[]>([]);
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const [taskFilter, setTaskFilter] = useState<TaskFilter>('ALL');

  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState<DevTaskPriority>('P1');
  const [newArea, setNewArea] = useState<DevTaskArea>('Owner');

  const [perf, setPerf] = useState<PerfSnapshot>(() => getPerfSnapshot());
  const [offlineItems, setOfflineItems] = useState<OfflineQueueItem[]>([]);
  const [queryStats, setQueryStats] = useState(() => {
    const allQueries = queryClient.getQueryCache().getAll();
    return {
      total: allQueries.length,
      stale: allQueries.filter((q) => q.isStale()).length,
      errored: allQueries.filter((q) => q.state.status === 'error').length,
    };
  });

  const refreshHealth = useCallback(async () => {
    setPerf(getPerfSnapshot());
    const queue = await getOfflineQueue();
    setOfflineItems(queue);

    const allQueries = queryClient.getQueryCache().getAll();
    const stale = allQueries.filter((q) => q.isStale()).length;
    const errored = allQueries.filter((q) => q.state.status === 'error').length;
    setQueryStats({
      total: allQueries.length,
      stale,
      errored,
    });
  }, []);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    void Promise.all([loadDevTasks(), getOfflineQueue()]).then(
      ([loaded, queue]) => {
        if (active) {
          setTasks(loaded);
          setTasksLoaded(true);
          setOfflineItems(queue);
        }
      }
    );
    return () => {
      active = false;
    };
  }, [allowed]);

  const persistTasks = useCallback((next: DevTaskItem[]) => {
    setTasks(next);
    void saveDevTasks(next);
  }, []);

  const handleAddTask = useCallback(() => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    const created = createDevTask({
      title: trimmed,
      priority: newPriority,
      area: newArea,
    });
    persistTasks([created, ...tasks]);
    setNewTitle('');
    showToast('Task added to Dev Monitor.');
  }, [newArea, newPriority, newTitle, persistTasks, showToast, tasks]);

  const handleCycleStatus = useCallback(
    (id: string) => {
      const next = tasks.map((t) =>
        t.id === id
          ? { ...t, status: cycleDevTaskStatus(t.status), updatedAt: Date.now() }
          : t
      );
      persistTasks(next);
    },
    [persistTasks, tasks]
  );

  const handleDeleteTask = useCallback(
    (id: string) => {
      persistTasks(tasks.filter((t) => t.id !== id));
    },
    [persistTasks, tasks]
  );

  const handleSeedRoadmap = useCallback(() => {
    const starter = getStarterRoadmapTasks();
    persistTasks([...starter, ...tasks]);
    showToast('PGwala roadmap tasks loaded.');
  }, [persistTasks, showToast, tasks]);

  const shareOrCopyText = useCallback(
    async (text: string, title: string, toastMessage: string) => {
      if (
        Platform.OS === 'web' &&
        typeof navigator !== 'undefined' &&
        navigator.clipboard?.writeText
      ) {
        try {
          await navigator.clipboard.writeText(text);
          showToast(toastMessage);
          return;
        } catch {
          // Fall through to Share
        }
      }
      try {
        await Share.share({ title, message: text });
      } catch {
        Alert.alert('Share Unavailable', 'Could not share text on this device.');
      }
    },
    [showToast]
  );

  const handleExportTasks = useCallback(() => {
    if (tasks.length === 0) {
      Alert.alert('No Tasks', 'Add at least one task before exporting.');
      return;
    }
    const md = exportDevTasksToMarkdown(tasks);
    void shareOrCopyText(
      md,
      'PGwala Dev Tasks',
      'Markdown task summary copied to clipboard.'
    );
  }, [shareOrCopyText, tasks]);

  const handleCopyDiagnostics = useCallback(() => {
    const report = [
      `PGwala Dev Diagnostics`,
      `Version: ${Constants.expoConfig?.version || '1.0.0'} (Expo ${
        Constants.expoConfig?.sdkVersion || 'runtime'
      })`,
      `Platform: ${Platform.OS} (${__DEV__ ? 'DEV' : 'PROD'})`,
      `Role: ${profile?.role || 'unknown'}`,
      `Supabase: ${maskSupabaseUrl(process.env.EXPO_PUBLIC_SUPABASE_URL)}`,
      `Queries: ${queryStats.total} total (${queryStats.stale} stale, ${queryStats.errored} error)`,
      `Offline Queue: ${offlineItems.length} pending`,
      `Perf Traces: ${perf.totals.completedTraces} (${perf.totals.totalRoundTrips} round trips)`,
    ].join('\n');
    void shareOrCopyText(
      report,
      'PGwala Diagnostics',
      'Diagnostics report copied to clipboard.'
    );
  }, [
    offlineItems.length,
    perf.totals.completedTraces,
    perf.totals.totalRoundTrips,
    profile?.role,
    queryStats.errored,
    queryStats.stale,
    queryStats.total,
    shareOrCopyText,
  ]);

  const handleClearQueryCache = useCallback(() => {
    Alert.alert(
      'Clear React Query Cache?',
      'All cached screen data will be invalidated and refetched on next visit.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear Cache',
          style: 'destructive',
          onPress: () => {
            queryClient.clear();
            void refreshHealth();
            showToast('React Query cache cleared.');
          },
        },
      ]
    );
  }, [refreshHealth, showToast]);

  const taskCounts = useMemo(() => {
    let todo = 0;
    let inProgress = 0;
    let done = 0;
    for (const t of tasks) {
      if (t.status === 'done') done += 1;
      else if (t.status === 'in_progress') inProgress += 1;
      else todo += 1;
    }
    const percent =
      tasks.length > 0 ? Math.round((done / tasks.length) * 100) : 0;
    return { todo, inProgress, done, total: tasks.length, percent };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    if (taskFilter === 'ALL') return tasks;
    return tasks.filter((t) => t.status === taskFilter);
  }, [taskFilter, tasks]);

  if (!allowed) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <OwnerHeader title="Developer Monitor" showBack />
        <View style={styles.blockedWrap}>
          <ShieldAlert size={36} color={OwnerTheme.colors.danger} />
          <Text style={styles.blockedTitle}>Developer Access Required</Text>
          <Text style={styles.blockedSub}>
            This hub is restricted to development builds or allowlisted
            developer accounts.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <OwnerHeader
        title="Developer Monitor"
        subtitle={`v${Constants.expoConfig?.version || '1.0.0'} • ${
          __DEV__ ? 'DEV' : 'PROD'
        }`}
        showBack
        rightAction={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Export tasks as Markdown"
            style={({ pressed }) => [
              styles.headerBtn,
              pressed && styles.pressedOpacity,
            ]}
            onPress={handleExportTasks}>
            <Copy size={14} color={OwnerTheme.colors.primary} />
            <Text style={styles.headerBtnText}>Export</Text>
          </Pressable>
        }
      />

      <View style={styles.contentWrap}>
        {/* Dark-Slate Dev Hero Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View>
              <Text style={styles.heroEyebrow}>PGWALA DEV HUB</Text>
              <Text style={styles.heroMetric}>
                {taskCounts.done}/{taskCounts.total}{' '}
                <Text style={styles.heroMetricSub}>tasks done</Text>
              </Text>
            </View>
            <View style={styles.rolePill}>
              <Text style={styles.rolePillText}>
                {(profile?.role || 'owner').toUpperCase()}
              </Text>
            </View>
          </View>

          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${taskCounts.percent}%` },
              ]}
            />
          </View>

          <View style={styles.heroFooterRow}>
            <Text style={styles.heroFooterText} numberOfLines={1}>
              DB: {maskSupabaseUrl(process.env.EXPO_PUBLIC_SUPABASE_URL)}
            </Text>
            <Text style={styles.heroFooterText}>
              {queryStats.total} queries · {offlineItems.length} queued
            </Text>
          </View>
        </View>

        <SegmentedFilter
          options={[
            { key: 'TASKS', label: 'My Tasks', count: taskCounts.total },
            { key: 'HEALTH', label: 'App Health' },
            { key: 'JUMP', label: 'Quick Jump' },
          ]}
          activeKey={activeTab}
          onSelect={(key) => {
            const nextTab = key as DevTab;
            setActiveTab(nextTab);
            if (nextTab === 'HEALTH') {
              void refreshHealth();
            }
          }}
          style={styles.segmentedFilter}
        />

        {activeTab === 'TASKS' && (
          <DevTasksTab
            tasks={tasks}
            filteredTasks={filteredTasks}
            tasksLoaded={tasksLoaded}
            taskFilter={taskFilter}
            taskCounts={taskCounts}
            newTitle={newTitle}
            newPriority={newPriority}
            newArea={newArea}
            onChangeTitle={setNewTitle}
            onSelectPriority={setNewPriority}
            onSelectArea={setNewArea}
            onAddTask={handleAddTask}
            onSelectFilter={setTaskFilter}
            onCycleStatus={handleCycleStatus}
            onDeleteTask={handleDeleteTask}
            onSeedRoadmap={handleSeedRoadmap}
          />
        )}

        {activeTab === 'HEALTH' && (
          <DevHealthTab
            queryStats={queryStats}
            perf={perf}
            offlineItems={offlineItems}
            onRefresh={() => void refreshHealth()}
            onResetPerf={() => {
              resetPerfMonitor();
              void refreshHealth();
              showToast('Perf traces reset.');
            }}
            onClearCache={handleClearQueryCache}
            onCopyDiagnostics={handleCopyDiagnostics}
          />
        )}

        {activeTab === 'JUMP' && <DevJumpTab />}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  contentWrap: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: OwnerTheme.colors.primaryLight,
  },
  pressedOpacity: {
    opacity: 0.75,
  },
  headerBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: OwnerTheme.colors.primary,
  },
  heroCard: {
    backgroundColor: '#0F172A',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.8,
  },
  heroMetric: {
    fontSize: 26,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 2,
  },
  heroMetricSub: {
    fontSize: 14,
    fontWeight: '500',
    color: '#94A3B8',
  },
  rolePill: {
    backgroundColor: 'rgba(56, 189, 248, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  rolePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#38BDF8',
  },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
    marginBottom: 10,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#10B981',
  },
  heroFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  heroFooterText: {
    fontSize: 11,
    color: '#CBD5E1',
  },
  segmentedFilter: {
    marginBottom: 12,
  },
  blockedWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 10,
  },
  blockedTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  blockedSub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
  },
});
