import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import {
  Check,
  ChevronDown,
  ExternalLink,
  Eye,
  RefreshCw,
  Search,
  UserCheck,
  X,
} from 'lucide-react-native';

import { OwnerTheme } from '@/constants/theme';
import {
  DevPreviewResidentOption,
  useDevPreview,
} from '@/context/dev-preview-context';
import { useToast } from '@/context/toast-context';
import { useModalBackHandler } from '@/hooks/use-modal-back-handler';
import {
  JumpRoleFilter,
  QUICK_JUMP_ROUTES,
  QuickJumpRouteItem,
} from '@/lib/dev-jump-routes';
import { formatRoomLabel } from '@/lib/ux-utils';

export { QUICK_JUMP_ROUTES };

const ROLE_GROUP_ORDER: {
  role: Exclude<JumpRoleFilter, 'ALL'>;
  title: string;
}[] = [
  { role: 'RESIDENT', title: 'Resident Screens' },
  { role: 'OWNER', title: 'Owner Screens' },
  { role: 'WARDEN', title: 'Warden Screens' },
  { role: 'ADMIN', title: 'Admin & Onboarding' },
];

const ROLE_FILTER_CHIPS: { key: JumpRoleFilter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'RESIDENT', label: 'Resident' },
  { key: 'OWNER', label: 'Owner' },
  { key: 'WARDEN', label: 'Warden' },
  { key: 'ADMIN', label: 'Admin' },
];

export function DevJumpTab() {
  const { showToast } = useToast();
  const {
    previewResidents,
    loadingPreviewResidents,
    selectedPreviewResident,
    selectedPreviewResidentId,
    previewPropertyName,
    refreshPreviewResidents,
    selectPreviewResident,
    startDevPreview,
  } = useDevPreview();

  const [roleFilter, setRoleFilter] = useState<JumpRoleFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');

  useModalBackHandler(pickerVisible, () => setPickerVisible(false));

  useEffect(() => {
    void refreshPreviewResidents(false);
  }, [refreshPreviewResidents]);

  const roleCounts = useMemo(() => {
    const counts: Record<JumpRoleFilter, number> = {
      ALL: QUICK_JUMP_ROUTES.length,
      OWNER: 0,
      RESIDENT: 0,
      WARDEN: 0,
      ADMIN: 0,
    };
    for (const r of QUICK_JUMP_ROUTES) {
      counts[r.role] += 1;
    }
    return counts;
  }, []);

  const filteredGroups = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    const matches = QUICK_JUMP_ROUTES.filter((item) => {
      if (roleFilter !== 'ALL' && item.role !== roleFilter) return false;
      if (!needle) return true;
      return (
        item.label.toLowerCase().includes(needle) ||
        item.subtitle.toLowerCase().includes(needle) ||
        String(item.path).toLowerCase().includes(needle)
      );
    });

    return ROLE_GROUP_ORDER.map((group) => ({
      title: group.title,
      role: group.role,
      routes: matches.filter((m) => m.role === group.role),
    })).filter((g) => g.routes.length > 0);
  }, [roleFilter, searchQuery]);

  const filteredPickerResidents = useMemo(() => {
    const needle = pickerSearch.trim().toLowerCase();
    if (!needle) return previewResidents;
    return previewResidents.filter(
      (r) =>
        r.full_name.toLowerCase().includes(needle) ||
        r.room_number.toLowerCase().includes(needle) ||
        (r.bed_label ?? '').toLowerCase().includes(needle)
    );
  }, [pickerSearch, previewResidents]);

  const handleJump = useCallback(
    (route: QuickJumpRouteItem) => {
      if (route.requiresResidentId) {
        if (!selectedPreviewResidentId) {
          showToast(
            'Select an active resident first to open this detail screen.'
          );
          return;
        }
        router.push({
          pathname: route.path as '/resident-profile' | '/edit-resident',
          params: { residentId: selectedPreviewResidentId },
        });
        return;
      }

      if (route.previewPersona) {
        startDevPreview(route.previewPersona);
      }
      router.push(route.path);
    },
    [selectedPreviewResidentId, showToast, startDevPreview]
  );

  const renderResidentPickerItem = useCallback(
    ({ item }: { item: DevPreviewResidentOption }) => {
      const isSelected = item.id === selectedPreviewResidentId;
      return (
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.pickerRow,
            isSelected && styles.pickerRowSelected,
            pressed && styles.pressedOpacity,
          ]}
          onPress={() => {
            selectPreviewResident(item.id);
            setPickerVisible(false);
            setPickerSearch('');
          }}>
          <View style={styles.flexOne}>
            <Text style={styles.pickerRowTitle} numberOfLines={1}>
              {item.full_name}
            </Text>
            <Text style={styles.pickerRowSub}>
              {formatRoomLabel(item.room_number)}
              {item.bed_label ? ` · Bed ${item.bed_label}` : ''}
            </Text>
          </View>
          {isSelected && <Check size={16} color={OwnerTheme.colors.primary} />}
        </Pressable>
      );
    },
    [selectPreviewResident, selectedPreviewResidentId]
  );

  const residentKeyExtractor = useCallback(
    (item: DevPreviewResidentOption) => item.id,
    []
  );

  return (
    <View style={styles.flexOne}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.jumpScrollContent}>
        {/* Resident Live Preview Selector Card */}
        <View style={styles.previewCard}>
          <View style={styles.previewTopRow}>
            <View style={styles.previewEyebrowRow}>
              <Eye size={13} color="#F59E0B" />
              <Text style={styles.previewEyebrow}>
                LIVE PREVIEW CONTEXT (READ-ONLY)
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh resident list"
              hitSlop={8}
              style={styles.refreshBtn}
              onPress={() => void refreshPreviewResidents(true)}>
              {loadingPreviewResidents ? (
                <ActivityIndicator size="small" color={OwnerTheme.colors.primary} />
              ) : (
                <RefreshCw size={13} color={OwnerTheme.colors.primary} />
              )}
            </Pressable>
          </View>

          <Text style={styles.previewPgMeta} numberOfLines={1}>
            PG: {previewPropertyName || 'No PG selected'}
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Switch preview resident"
            style={({ pressed }) => [
              styles.selectorBtn,
              pressed && styles.pressedOpacity,
            ]}
            onPress={() => {
              if (previewResidents.length === 0) {
                showToast('No active residents in this PG yet.');
                return;
              }
              setPickerVisible(true);
            }}>
            <UserCheck size={16} color={OwnerTheme.colors.primary} />
            <View style={styles.flexOne}>
              <Text style={styles.selectorName} numberOfLines={1}>
                {selectedPreviewResident
                  ? selectedPreviewResident.full_name
                  : loadingPreviewResidents
                    ? 'Loading active residents...'
                    : 'No active residents (empty-state preview)'}
              </Text>
              <Text style={styles.selectorSub} numberOfLines={1}>
                {selectedPreviewResident
                  ? `${formatRoomLabel(selectedPreviewResident.room_number)}${
                      selectedPreviewResident.bed_label
                        ? ` · Bed ${selectedPreviewResident.bed_label}`
                        : ''
                    } · ${previewResidents.length} active in PG`
                  : 'Resident screens will render their empty state'}
              </Text>
            </View>
            <ChevronDown size={16} color="#64748B" />
          </Pressable>
        </View>

        {/* Search Input */}
        <View style={styles.searchWrap}>
          <Search size={15} color="#64748B" />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search screens or routes..."
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
          />
          {searchQuery.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={8}
              onPress={() => setSearchQuery('')}>
              <X size={15} color="#64748B" />
            </Pressable>
          )}
        </View>

        {/* Role Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}>
          {ROLE_FILTER_CHIPS.map((chip) => {
            const active = roleFilter === chip.key;
            return (
              <Pressable
                key={chip.key}
                accessibilityRole="button"
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setRoleFilter(chip.key)}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {chip.label} ({roleCounts[chip.key]})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Route Groups */}
        {filteredGroups.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No matching screens</Text>
            <Text style={styles.emptySub}>
              Try clearing the search query or switching role filters.
            </Text>
          </View>
        ) : (
          filteredGroups.map((group) => (
            <View key={group.role} style={styles.sectionCard}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>
                  {group.title} ({group.routes.length})
                </Text>
                {(group.role === 'RESIDENT' || group.role === 'WARDEN') && (
                  <View style={styles.readOnlyPill}>
                    <Text style={styles.readOnlyPillText}>READ-ONLY</Text>
                  </View>
                )}
              </View>
              <View style={styles.jumpList}>
                {group.routes.map((route) => {
                  const disabledDetail =
                    Boolean(route.requiresResidentId) &&
                    !selectedPreviewResidentId;
                  return (
                    <Pressable
                      key={route.id}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.jumpRow,
                        disabledDetail && styles.jumpRowMuted,
                        pressed && styles.pressedOpacity,
                      ]}
                      onPress={() => handleJump(route)}>
                      <View style={styles.flexOne}>
                        <Text style={styles.jumpTitle}>{route.label}</Text>
                        <Text style={styles.jumpSub}>{route.subtitle}</Text>
                      </View>
                      <ExternalLink size={15} color="#64748B" />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {/* Resident Picker Modal */}
      <Modal
        visible={pickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Preview as Resident</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close resident picker"
                hitSlop={8}
                onPress={() => setPickerVisible(false)}>
                <X size={20} color="#475569" />
              </Pressable>
            </View>

            <View style={styles.modalSearchWrap}>
              <Search size={14} color="#64748B" />
              <TextInput
                value={pickerSearch}
                onChangeText={setPickerSearch}
                placeholder="Filter by name or room..."
                placeholderTextColor="#94A3B8"
                style={styles.searchInput}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            <FlatList
              data={filteredPickerResidents}
              keyExtractor={residentKeyExtractor}
              renderItem={renderResidentPickerItem}
              keyboardShouldPersistTaps="handled"
              style={styles.modalList}
              contentContainerStyle={styles.modalListContent}
              ListEmptyComponent={
                <Text style={styles.modalEmptyText}>
                  No residents match &ldquo;{pickerSearch}&rdquo;.
                </Text>
              }
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  jumpScrollContent: {
    paddingBottom: 36,
    gap: 12,
  },
  previewCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#FDE68A',
    padding: 12,
    gap: 8,
  },
  previewTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  previewEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: '#92400E',
    letterSpacing: 0.4,
  },
  refreshBtn: {
    padding: 4,
  },
  previewPgMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: '#78350F',
  },
  selectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  selectorName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  selectorSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    height: 42,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#0F172A',
    paddingVertical: 0,
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  chipActive: {
    backgroundColor: '#0F172A',
    borderColor: '#0F172A',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  chipTextActive: {
    color: '#FFFFFF',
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
    gap: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  readOnlyPill: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  readOnlyPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#92400E',
  },
  jumpList: {
    gap: 8,
    marginTop: 10,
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
  jumpRowMuted: {
    opacity: 0.6,
  },
  pressedOpacity: {
    opacity: 0.72,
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
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 20,
    alignItems: 'center',
    gap: 4,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  emptySub: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    maxHeight: '75%',
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 10,
    height: 38,
  },
  modalList: {
    maxHeight: 340,
  },
  modalListContent: {
    gap: 8,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  pickerRowSelected: {
    backgroundColor: '#F0F9FF',
    borderColor: OwnerTheme.colors.primary,
  },
  pickerRowTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  pickerRowSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  modalEmptyText: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    paddingVertical: 18,
  },
});
