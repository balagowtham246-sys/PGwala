import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { OwnerTheme } from '@/constants/theme';
import { triggerSelectionHaptic } from '@/lib/haptics';
import type { ResidentGender } from '@/lib/ux-utils';

import type { DuesFilter, GateStatusFilter } from './ResidentDirectoryToolbar';

export type GenderFilter = 'all' | ResidentGender;

export interface ResidentFilterSheetProps {
  visible: boolean;
  onClose: () => void;
  statusFilter: GateStatusFilter;
  onChangeStatusFilter: (val: GateStatusFilter) => void;
  duesFilter: DuesFilter;
  onChangeDuesFilter: (val: DuesFilter) => void;
  genderFilter: GenderFilter;
  onChangeGenderFilter: (val: GenderFilter) => void;
  effectiveRoomFilter: string;
  availableRooms: string[];
  onChangeRoomFilter: (val: string) => void;
  onClearAll: () => void;
  resultCount: number;
}

export function ResidentFilterSheet({
  visible,
  onClose,
  statusFilter,
  onChangeStatusFilter,
  duesFilter,
  onChangeDuesFilter,
  genderFilter,
  onChangeGenderFilter,
  effectiveRoomFilter,
  availableRooms,
  onChangeRoomFilter,
  onClearAll,
  resultCount,
}: ResidentFilterSheetProps) {
  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      title="Filter Residents"
      maxHeight="82%">
      <ScrollView style={styles.sheetScroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.sheetSectionLabel}>Status</Text>
        <View style={styles.wrappedChipsContainer}>
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'IN', label: 'Inside' },
              { key: 'OUT', label: 'Outside' },
            ] as const
          ).map((opt) => {
            const active = statusFilter === opt.key;
            return (
              <Pressable
                key={opt.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => {
                  triggerSelectionHaptic();
                  onChangeStatusFilter(opt.key);
                }}>
                <Text
                  style={[
                    styles.filterChipText,
                    active && styles.filterChipTextActive,
                  ]}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.sheetSectionLabel, styles.sheetSectionGap]}>
          Dues
        </Text>
        <View style={styles.wrappedChipsContainer}>
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'pending', label: 'Pending' },
              { key: 'clear', label: 'Clear' },
            ] as const
          ).map((opt) => {
            const active = duesFilter === opt.key;
            return (
              <Pressable
                key={opt.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => {
                  triggerSelectionHaptic();
                  onChangeDuesFilter(opt.key);
                }}>
                <Text
                  style={[
                    styles.filterChipText,
                    active && styles.filterChipTextActive,
                  ]}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.sheetSectionLabel, styles.sheetSectionGap]}>
          Gender
        </Text>
        <View style={styles.wrappedChipsContainer}>
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'male', label: 'Male' },
              { key: 'female', label: 'Female' },
              { key: 'other', label: 'Other' },
            ] as const
          ).map((opt) => {
            const active = genderFilter === opt.key;
            return (
              <Pressable
                key={opt.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => {
                  triggerSelectionHaptic();
                  onChangeGenderFilter(opt.key);
                }}>
                <Text
                  style={[
                    styles.filterChipText,
                    active && styles.filterChipTextActive,
                  ]}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.sheetSectionLabel, styles.sheetSectionGap]}>
          Room
        </Text>
        <View style={styles.wrappedChipsContainer}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: effectiveRoomFilter === 'all' }}
            style={[
              styles.filterChip,
              effectiveRoomFilter === 'all' && styles.filterChipActive,
            ]}
            onPress={() => {
              triggerSelectionHaptic();
              onChangeRoomFilter('all');
            }}>
            <Text
              style={[
                styles.filterChipText,
                effectiveRoomFilter === 'all' && styles.filterChipTextActive,
              ]}>
              All
            </Text>
          </Pressable>
          {availableRooms.map((roomCode) => {
            const active = effectiveRoomFilter === roomCode;
            return (
              <Pressable
                key={roomCode}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => {
                  triggerSelectionHaptic();
                  onChangeRoomFilter(roomCode);
                }}>
                <Text
                  style={[
                    styles.filterChipText,
                    active && styles.filterChipTextActive,
                  ]}>
                  Room {roomCode}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <View style={styles.sheetFooter}>
        <Pressable
          accessibilityRole="button"
          style={styles.sheetResetBtn}
          onPress={onClearAll}>
          <Text style={styles.sheetResetBtnText}>Clear all</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={styles.sheetApplyBtn}
          onPress={onClose}>
          <Text style={styles.sheetApplyBtnText}>
            Show {resultCount} {resultCount === 1 ? 'resident' : 'residents'}
          </Text>
        </Pressable>
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  sheetScroll: {
    maxHeight: 400,
  },
  sheetSectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: OwnerTheme.colors.textPrimary,
    marginBottom: 10,
  },
  sheetSectionGap: {
    marginTop: 18,
  },
  wrappedChipsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: OwnerTheme.colors.surfaceElevated,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: OwnerTheme.radius.full,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
  },
  filterChipActive: {
    backgroundColor: OwnerTheme.colors.primary,
    borderColor: OwnerTheme.colors.primary,
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
  },
  filterChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  sheetFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: OwnerTheme.colors.borderLight,
  },
  sheetResetBtn: {
    flex: 1,
    height: 46,
    borderRadius: OwnerTheme.radius.md,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetResetBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
  },
  sheetApplyBtn: {
    flex: 2,
    height: 46,
    borderRadius: OwnerTheme.radius.md,
    backgroundColor: OwnerTheme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetApplyBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
