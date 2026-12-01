import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react-native';

import { ErrorState } from '@/components/ui/owner';
import { OwnerTheme } from '@/constants/theme';
import { triggerSelectionHaptic } from '@/lib/haptics';

export type GateStatusFilter = 'all' | 'IN' | 'OUT';
export type DuesFilter = 'all' | 'pending' | 'clear';

export interface ResidentDirectoryToolbarProps {
  quickCounts: {
    all: number;
    unpaid: number;
    outside: number;
    inside: number;
  };
  totalBeds?: number | null;
  viewMode: 'map' | 'list';
  onChangeViewMode: (mode: 'map' | 'list') => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  statusFilter: GateStatusFilter;
  duesFilter: DuesFilter;
  onSelectAllQuick: () => void;
  onToggleUnpaidQuick: () => void;
  onToggleOutsideQuick: () => void;
  onToggleInsideQuick: () => void;
  activeFilterCount: number;
  filteredCount: number;
  onOpenFilterSheet: () => void;
  onClearFilters: () => void;
  errorMessage: string | null;
  onRetryError: () => void;
}

export function ResidentDirectoryToolbar({
  quickCounts,
  totalBeds,
  viewMode,
  onChangeViewMode,
  searchQuery,
  onChangeSearchQuery,
  statusFilter,
  duesFilter,
  onSelectAllQuick,
  onToggleUnpaidQuick,
  onToggleOutsideQuick,
  onToggleInsideQuick,
  activeFilterCount,
  filteredCount,
  onOpenFilterSheet,
  onClearFilters,
  errorMessage,
  onRetryError,
}: ResidentDirectoryToolbarProps) {
  return (
    <View style={styles.toolbarHeaderWrap}>
      {/* Compact Occupancy & Dues Strip */}
      <View style={styles.occupancyStrip}>
        <View style={styles.stripCol}>
          <Text style={styles.stripValueWhite}>{quickCounts.all}</Text>
          <Text style={styles.stripLabel}>Active</Text>
        </View>
        <View style={styles.stripDivider} />
        <View style={styles.stripCol}>
          <Text style={styles.stripValueBlue}>
            {totalBeds ? `${quickCounts.all}/${totalBeds}` : `${quickCounts.inside}`}
          </Text>
          <Text style={styles.stripLabel}>{totalBeds ? 'Beds' : 'Inside'}</Text>
        </View>
        <View style={styles.stripDivider} />
        <View style={styles.stripCol}>
          <Text
            style={[
              styles.stripValueDues,
              { color: quickCounts.unpaid > 0 ? '#FCA5A5' : '#34D399' },
            ]}>
            {quickCounts.unpaid}
          </Text>
          <Text style={styles.stripLabel}>With Dues</Text>
        </View>
      </View>

      {/* Bed Map | List View Toggle */}
      <View style={styles.viewToggleRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: viewMode === 'map' }}
          style={[
            styles.viewToggleBtn,
            viewMode === 'map' && styles.viewToggleBtnActive,
          ]}
          onPress={() => {
            if (viewMode !== 'map') {
              triggerSelectionHaptic();
              onChangeViewMode('map');
            }
          }}>
          <LayoutGrid
            size={14}
            color={viewMode === 'map' ? '#FFFFFF' : OwnerTheme.colors.textSecondary}
          />
          <Text
            style={[
              styles.viewToggleText,
              viewMode === 'map' && styles.viewToggleTextActive,
            ]}>
            Bed Map
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: viewMode === 'list' }}
          style={[
            styles.viewToggleBtn,
            viewMode === 'list' && styles.viewToggleBtnActive,
          ]}
          onPress={() => {
            if (viewMode !== 'list') {
              triggerSelectionHaptic();
              onChangeViewMode('list');
            }
          }}>
          <List
            size={14}
            color={viewMode === 'list' ? '#FFFFFF' : OwnerTheme.colors.textSecondary}
          />
          <Text
            style={[
              styles.viewToggleText,
              viewMode === 'list' && styles.viewToggleTextActive,
            ]}>
            List
          </Text>
        </Pressable>
      </View>

      {/* Search Bar */}
      <View style={styles.searchBarWrap}>
        <Search size={16} color={OwnerTheme.colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          value={searchQuery}
          onChangeText={onChangeSearchQuery}
          placeholder={
            viewMode === 'map'
              ? 'Search room, bed, resident, or phone...'
              : 'Search name, room, or phone...'
          }
          placeholderTextColor={OwnerTheme.colors.textMuted}
          returnKeyType="search"
          autoCorrect={false}
        />
        {searchQuery.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={8}
            onPress={() => onChangeSearchQuery('')}>
            <X size={16} color={OwnerTheme.colors.textSecondary} />
          </Pressable>
        )}
      </View>

      {viewMode === 'list' && (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickChipsRow}
            keyboardShouldPersistTaps="handled">
            {(
              [
                {
                  key: 'all',
                  label: `All (${quickCounts.all})`,
                  active: statusFilter === 'all' && duesFilter === 'all',
                  onPress: onSelectAllQuick,
                },
                {
                  key: 'unpaid',
                  label: `Unpaid Dues (${quickCounts.unpaid})`,
                  active: duesFilter === 'pending',
                  onPress: onToggleUnpaidQuick,
                },
                {
                  key: 'outside',
                  label: `Outside (${quickCounts.outside})`,
                  active: statusFilter === 'OUT',
                  onPress: onToggleOutsideQuick,
                },
                {
                  key: 'inside',
                  label: `Inside (${quickCounts.inside})`,
                  active: statusFilter === 'IN',
                  onPress: onToggleInsideQuick,
                },
              ] as const
            ).map((chip) => (
              <Pressable
                key={chip.key}
                accessibilityRole="button"
                accessibilityState={{ selected: chip.active }}
                style={[styles.quickChip, chip.active && styles.quickChipActive]}
                onPress={chip.onPress}>
                <Text
                  style={[
                    styles.quickChipText,
                    chip.active && styles.quickChipTextActive,
                  ]}>
                  {chip.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <View style={styles.filterToolbarRow}>
            <View style={styles.filterToolbarLeft}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open resident filters"
                style={[
                  styles.filtersBtn,
                  activeFilterCount > 0 && styles.filtersBtnActive,
                ]}
                onPress={onOpenFilterSheet}>
                <SlidersHorizontal
                  size={14}
                  color={
                    activeFilterCount > 0
                      ? OwnerTheme.colors.primary
                      : OwnerTheme.colors.textSecondary
                  }
                />
                <Text
                  style={[
                    styles.filtersBtnText,
                    activeFilterCount > 0 && styles.filtersBtnTextActive,
                  ]}>
                  Filters
                </Text>
                {activeFilterCount > 0 && (
                  <View style={styles.filterCountBadge}>
                    <Text style={styles.filterCountBadgeText}>
                      {activeFilterCount}
                    </Text>
                  </View>
                )}
              </Pressable>

              {activeFilterCount > 0 && (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  style={styles.clearAllBtn}
                  onPress={onClearFilters}>
                  <Text style={styles.clearAllText}>Clear all</Text>
                </Pressable>
              )}
            </View>

            <Text style={styles.countMeta}>
              {filteredCount} {filteredCount === 1 ? 'resident' : 'residents'}
            </Text>
          </View>
        </>
      )}

      {errorMessage ? (
        <ErrorState
          message={errorMessage}
          onRetry={onRetryError}
          style={styles.errorBanner}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  toolbarHeaderWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  occupancyStrip: {
    flexDirection: 'row',
    backgroundColor: '#0F172A',
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 10,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stripCol: {
    flex: 1,
    alignItems: 'center',
  },
  stripDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  stripValueWhite: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  stripValueBlue: {
    fontSize: 18,
    fontWeight: '800',
    color: '#38BDF8',
  },
  stripValueDues: {
    fontSize: 18,
    fontWeight: '800',
  },
  stripLabel: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '600',
  },
  viewToggleRow: {
    flexDirection: 'row',
    backgroundColor: OwnerTheme.colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.borderLight,
    padding: 3,
    marginBottom: 10,
  },
  viewToggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 9,
  },
  viewToggleBtnActive: {
    backgroundColor: OwnerTheme.colors.primary,
  },
  viewToggleText: {
    fontSize: 13,
    fontWeight: '700',
    color: OwnerTheme.colors.textSecondary,
  },
  viewToggleTextActive: {
    color: '#FFFFFF',
  },
  searchBarWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: OwnerTheme.colors.surface,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    borderRadius: OwnerTheme.radius.md,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: OwnerTheme.colors.textPrimary,
    paddingVertical: 0,
  },
  quickChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingRight: 4,
  },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: OwnerTheme.radius.full,
    backgroundColor: OwnerTheme.colors.surface,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
  },
  quickChipActive: {
    backgroundColor: OwnerTheme.colors.primary,
    borderColor: OwnerTheme.colors.primary,
  },
  quickChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
  },
  quickChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  filterToolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    marginBottom: 14,
  },
  filterToolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filtersBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: OwnerTheme.colors.surface,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    borderRadius: OwnerTheme.radius.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filtersBtnActive: {
    borderColor: OwnerTheme.colors.primary,
    backgroundColor: OwnerTheme.colors.primaryLight,
  },
  filtersBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: OwnerTheme.colors.textPrimary,
  },
  filtersBtnTextActive: {
    color: OwnerTheme.colors.primary,
    fontWeight: '700',
  },
  filterCountBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: OwnerTheme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  filterCountBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  clearAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: OwnerTheme.radius.full,
    backgroundColor: '#E2E8F0',
  },
  clearAllText: {
    fontSize: 12,
    fontWeight: '600',
    color: OwnerTheme.colors.textPrimary,
  },
  countMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
  },
  errorBanner: {
    marginBottom: 12,
  },
});
