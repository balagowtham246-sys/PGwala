import React, { useCallback } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  CheckCircle2,
  Circle,
  Clock,
  Plus,
  Rocket,
  Trash2,
} from 'lucide-react-native';

import { OwnerTheme } from '@/constants/theme';
import {
  DEV_TASK_AREAS,
  DEV_TASK_PRIORITIES,
  DevTaskArea,
  DevTaskItem,
  DevTaskPriority,
  DevTaskStatus,
} from '@/lib/dev-tasks';

export type TaskFilter = 'ALL' | DevTaskStatus;

const PRIORITY_COLORS: Record<
  DevTaskPriority,
  { bg: string; text: string; border: string }
> = {
  P0: { bg: '#FEF2F2', text: '#B91C1C', border: '#FECACA' },
  P1: { bg: '#FFFBEB', text: '#B45309', border: '#FDE68A' },
  P2: { bg: '#F1F5F9', text: '#475569', border: '#CBD5E1' },
};

export interface DevTaskCounts {
  todo: number;
  inProgress: number;
  done: number;
  total: number;
  percent: number;
}

export interface DevTasksTabProps {
  tasks: DevTaskItem[];
  filteredTasks: DevTaskItem[];
  tasksLoaded: boolean;
  taskFilter: TaskFilter;
  taskCounts: DevTaskCounts;
  newTitle: string;
  newPriority: DevTaskPriority;
  newArea: DevTaskArea;
  onChangeTitle: (val: string) => void;
  onSelectPriority: (p: DevTaskPriority) => void;
  onSelectArea: (area: DevTaskArea) => void;
  onAddTask: () => void;
  onSelectFilter: (filter: TaskFilter) => void;
  onCycleStatus: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onSeedRoadmap: () => void;
}

export function DevTasksTab({
  tasks,
  filteredTasks,
  tasksLoaded,
  taskFilter,
  taskCounts,
  newTitle,
  newPriority,
  newArea,
  onChangeTitle,
  onSelectPriority,
  onSelectArea,
  onAddTask,
  onSelectFilter,
  onCycleStatus,
  onDeleteTask,
  onSeedRoadmap,
}: DevTasksTabProps) {
  const renderTaskItem = useCallback(
    ({ item }: { item: DevTaskItem }) => {
      const prioStyle = PRIORITY_COLORS[item.priority];
      const isDone = item.status === 'done';
      const isInProgress = item.status === 'in_progress';

      return (
        <View style={[styles.taskCard, isDone && styles.taskCardDone]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Cycle status for ${item.title}`}
            style={styles.taskStatusBtn}
            onPress={() => onCycleStatus(item.id)}>
            {isDone ? (
              <CheckCircle2 size={20} color="#10B981" />
            ) : isInProgress ? (
              <Clock size={20} color="#F59E0B" />
            ) : (
              <Circle size={20} color="#94A3B8" />
            )}
          </Pressable>

          <Pressable
            style={styles.taskBody}
            onPress={() => onCycleStatus(item.id)}>
            <Text
              style={[styles.taskTitle, isDone && styles.taskTitleDone]}
              numberOfLines={2}>
              {item.title}
            </Text>
            <View style={styles.taskMetaRow}>
              <View
                style={[
                  styles.metaChip,
                  {
                    backgroundColor: prioStyle.bg,
                    borderColor: prioStyle.border,
                  },
                ]}>
                <Text style={[styles.metaChipText, { color: prioStyle.text }]}>
                  {item.priority}
                </Text>
              </View>
              <View style={styles.areaChip}>
                <Text style={styles.areaChipText}>{item.area}</Text>
              </View>
              <Text style={styles.statusLabelText}>
                {isDone ? 'Done' : isInProgress ? 'In progress' : 'Todo'}
              </Text>
            </View>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete ${item.title}`}
            hitSlop={8}
            style={styles.deleteBtn}
            onPress={() => onDeleteTask(item.id)}>
            <Trash2 size={16} color="#94A3B8" />
          </Pressable>
        </View>
      );
    },
    [onCycleStatus, onDeleteTask]
  );

  const taskKeyExtractor = useCallback((item: DevTaskItem) => item.id, []);

  return (
    <View style={styles.flexOne}>
      {/* Quick-Add Composer */}
      <View style={styles.composerCard}>
        <View style={styles.composerRow}>
          <TextInput
            style={styles.composerInput}
            placeholder="Add a PGwala task or bug..."
            placeholderTextColor="#94A3B8"
            value={newTitle}
            onChangeText={onChangeTitle}
            onSubmitEditing={onAddTask}
            returnKeyType="done"
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add task"
            disabled={!newTitle.trim()}
            style={[
              styles.addBtn,
              !newTitle.trim() && styles.addBtnDisabled,
            ]}
            onPress={onAddTask}>
            <Plus size={18} color="#FFFFFF" />
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pickerRow}>
          {DEV_TASK_PRIORITIES.map((p) => {
            const active = newPriority === p;
            return (
              <Pressable
                key={p}
                style={[styles.smallPill, active && styles.smallPillActive]}
                onPress={() => onSelectPriority(p)}>
                <Text
                  style={[
                    styles.smallPillText,
                    active && styles.smallPillTextActive,
                  ]}>
                  {p}
                </Text>
              </Pressable>
            );
          })}
          <View style={styles.pillDivider} />
          {DEV_TASK_AREAS.map((area) => {
            const active = newArea === area;
            return (
              <Pressable
                key={area}
                style={[styles.smallPill, active && styles.smallPillActive]}
                onPress={() => onSelectArea(area)}>
                <Text
                  style={[
                    styles.smallPillText,
                    active && styles.smallPillTextActive,
                  ]}>
                  {area}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Status Filter Row */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroll}
        contentContainerStyle={styles.filterScrollContent}>
        {(
          [
            { key: 'ALL', label: `All (${taskCounts.total})` },
            { key: 'todo', label: `Todo (${taskCounts.todo})` },
            { key: 'in_progress', label: `Doing (${taskCounts.inProgress})` },
            { key: 'done', label: `Done (${taskCounts.done})` },
          ] as { key: TaskFilter; label: string }[]
        ).map((f) => {
          const active = taskFilter === f.key;
          return (
            <Pressable
              key={f.key}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => onSelectFilter(f.key)}>
              <Text
                style={[
                  styles.filterChipText,
                  active && styles.filterChipTextActive,
                ]}>
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <FlatList
        data={filteredTasks}
        keyExtractor={taskKeyExtractor}
        renderItem={renderTaskItem}
        ItemSeparatorComponent={TaskSeparator}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          tasksLoaded ? (
            <View style={styles.emptyCard}>
              <Rocket size={26} color={OwnerTheme.colors.primary} />
              <Text style={styles.emptyTitle}>No tasks here yet</Text>
              <Text style={styles.emptySub}>
                Add your own tasks above, or load the PGwala polish roadmap in
                one tap.
              </Text>
              {tasks.length === 0 && (
                <Pressable style={styles.seedBtn} onPress={onSeedRoadmap}>
                  <Text style={styles.seedBtnText}>
                    + Load PGwala Roadmap
                  </Text>
                </Pressable>
              )}
            </View>
          ) : undefined
        }
      />
    </View>
  );
}

function TaskSeparator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  composerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    marginBottom: 10,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  composerInput: {
    flex: 1,
    height: 40,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#0F172A',
  },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: OwnerTheme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnDisabled: {
    opacity: 0.45,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 10,
  },
  pillDivider: {
    width: 1,
    height: 16,
    backgroundColor: '#CBD5E1',
    marginHorizontal: 2,
  },
  smallPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  smallPillActive: {
    backgroundColor: '#0F172A',
    borderColor: '#0F172A',
  },
  smallPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  smallPillTextActive: {
    color: '#FFFFFF',
  },
  filterScroll: {
    flexGrow: 0,
    marginBottom: 10,
  },
  filterScrollContent: {
    gap: 6,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterChipActive: {
    backgroundColor: OwnerTheme.colors.primaryLight,
    borderColor: OwnerTheme.colors.primary,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  filterChipTextActive: {
    color: OwnerTheme.colors.primary,
  },
  listContent: {
    paddingBottom: 32,
  },
  separator: {
    height: 8,
  },
  taskCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    gap: 10,
  },
  taskCardDone: {
    opacity: 0.68,
    backgroundColor: '#F8FAFC',
  },
  taskStatusBtn: {
    padding: 2,
  },
  taskBody: {
    flex: 1,
  },
  taskTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  taskTitleDone: {
    textDecorationLine: 'line-through',
    color: '#64748B',
  },
  taskMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  metaChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  metaChipText: {
    fontSize: 10,
    fontWeight: '700',
  },
  areaChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
  },
  areaChipText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#475569',
  },
  statusLabelText: {
    fontSize: 11,
    color: '#64748B',
    marginLeft: 'auto',
  },
  deleteBtn: {
    padding: 4,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 24,
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  emptySub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  seedBtn: {
    marginTop: 6,
    backgroundColor: '#0F172A',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  seedBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
