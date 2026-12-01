import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Minus, Plus } from 'lucide-react-native';

import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { OwnerTheme } from '@/constants/theme';
import { useToast } from '@/context/toast-context';
import {
  useOwnerDashboardQuery,
  useOwnerReleaseWmMutation,
  useOwnerSetWmOutOfOrderMutation,
} from '@/hooks/use-dashboards';
import { extractErrorMessage } from '@/lib/error-utils';
import { supabase } from '@/lib/supabase';

interface WashingMachineRow {
  id: string;
  machine_number: number;
  machine_name: string | null;
}

const getWmNamesStorageKey = (propertyId: string) =>
  `@pgwala_wm_names:${propertyId}`;

export interface OwnerWashingMachinesSheetProps {
  visible: boolean;
  propertyId: string | null;
  propertyName?: string | null;
  onClose: () => void;
  onCountChanged?: (count: number, loading: boolean) => void;
}

export function OwnerWashingMachinesSheet({
  visible,
  propertyId,
  propertyName,
  onClose,
  onCountChanged,
}: OwnerWashingMachinesSheetProps) {
  const { showToast } = useToast();

  const [wmModalTab, setWmModalTab] = useState<'live' | 'configure'>('live');
  const [wmCount, setWmCount] = useState<number>(2);
  const [initialWmCount, setInitialWmCount] = useState<number>(2);
  const [wmNames, setWmNames] = useState<Record<number, string>>({
    1: 'Washing Machine 1',
    2: 'Washing Machine 2',
  });
  const [savingWm, setSavingWm] = useState(false);

  const dashboardQuery = useOwnerDashboardQuery(
    propertyId,
    Boolean(propertyId) && visible
  );
  const releaseWmMutation = useOwnerReleaseWmMutation();
  const outOfOrderWmMutation = useOwnerSetWmOutOfOrderMutation();

  const wmUnits = dashboardQuery.data?.wmUnits ?? [];
  const wmSummary = dashboardQuery.data?.wmSummary ?? {
    totalCount: wmCount,
    inUseCount: 0,
    freeCount: wmCount,
    outOfOrderCount: 0,
  };
  const outOfOrderCount =
    wmSummary.outOfOrderCount ??
    wmUnits.filter((u) => u.status === 'out_of_order').length;
  const busyMachineId = releaseWmMutation.isPending
    ? releaseWmMutation.variables.machineId
    : outOfOrderWmMutation.isPending
      ? outOfOrderWmMutation.variables.machineId
      : null;

  const fetchWmDataForProperty = useCallback(async (propId: string) => {
    let storedNames: Record<string, string> = {};
    try {
      const raw = await AsyncStorage.getItem(getWmNamesStorageKey(propId));
      if (raw) {
        storedNames = JSON.parse(raw) as Record<string, string>;
      }
    } catch {
      // Ignore AsyncStorage read errors
    }

    const { data, count, error } = await supabase
      .from('washing_machines')
      .select('id, machine_number, machine_name', { count: 'exact' })
      .eq('property_id', propId)
      .eq('is_active', true)
      .order('machine_number', { ascending: true });

    if (error) return null;

    const rows = (data ?? []) as WashingMachineRow[];
    const resolvedCount =
      rows.length > 0
        ? rows.length
        : typeof count === 'number' && count > 0
          ? count
          : 2;

    const nextNames: Record<number, string> = {};
    for (const [k, v] of Object.entries(storedNames)) {
      const parsedNum = Number(k);
      if (Number.isInteger(parsedNum) && parsedNum >= 1 && v?.trim()) {
        nextNames[parsedNum] = v.trim();
      }
    }

    for (const row of rows) {
      const defaultLabel = `Washing Machine ${row.machine_number}`;
      const dbName = row.machine_name?.trim();
      const fallbackName = storedNames[String(row.machine_number)]?.trim();
      nextNames[row.machine_number] =
        dbName && dbName !== defaultLabel
          ? dbName
          : fallbackName || dbName || defaultLabel;
    }

    for (let num = 1; num <= resolvedCount; num++) {
      if (!nextNames[num]) {
        nextNames[num] = `Washing Machine ${num}`;
      }
    }

    return { resolvedCount, nextNames };
  }, []);

  const loadWmData = useCallback(async () => {
    if (!propertyId) return;
    try {
      onCountChanged?.(wmCount, true);
      const res = await fetchWmDataForProperty(propertyId);
      if (res) {
        setWmCount(res.resolvedCount);
        setInitialWmCount(res.resolvedCount);
        setWmNames(res.nextNames);
        onCountChanged?.(res.resolvedCount, false);
      } else {
        onCountChanged?.(wmCount, false);
      }
    } catch {
      onCountChanged?.(wmCount, false);
    }
  }, [fetchWmDataForProperty, propertyId, onCountChanged, wmCount]);

  useEffect(() => {
    if (!propertyId) return;
    let active = true;
    (async () => {
      try {
        const res = await fetchWmDataForProperty(propertyId);
        if (!active || !res) return;
        setWmCount(res.resolvedCount);
        setInitialWmCount(res.resolvedCount);
        setWmNames(res.nextNames);
        onCountChanged?.(res.resolvedCount, false);
      } catch {
        // Graceful fallback
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchWmDataForProperty, propertyId, onCountChanged]);

  useEffect(() => {
    if (!visible || !propertyId) return;
    let active = true;
    (async () => {
      try {
        const res = await fetchWmDataForProperty(propertyId);
        if (!active || !res) return;
        setWmCount(res.resolvedCount);
        setInitialWmCount(res.resolvedCount);
        setWmNames(res.nextNames);
        onCountChanged?.(res.resolvedCount, false);
      } catch {
        // Graceful fallback
      }
    })();
    return () => {
      active = false;
    };
  }, [visible, propertyId, fetchWmDataForProperty, onCountChanged]);

  const handleClose = useCallback(() => {
    setWmModalTab('live');
    onClose();
  }, [onClose]);

  const handleOwnerReleaseWm = (machineId: string, machineName: string) => {
    if (!propertyId) return;
    Alert.alert(
      'Free Up Machine',
      `Are you sure you want to free up ${machineName}? This will end the current resident's session.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Free Up',
          style: 'destructive',
          onPress: async () => {
            try {
              await releaseWmMutation.mutateAsync({ propertyId, machineId });
            } catch (err) {
              Alert.alert(
                'Error',
                err instanceof Error
                  ? err.message
                  : 'Failed to release washing machine.'
              );
            }
          },
        },
      ]
    );
  };

  const handleOwnerSetOutOfOrder = (
    machineId: string,
    machineName: string,
    outOfOrder: boolean,
    isInUse: boolean
  ) => {
    if (!propertyId) return;
    const applyChange = async () => {
      try {
        await outOfOrderWmMutation.mutateAsync({
          propertyId,
          machineId,
          outOfOrder,
        });
      } catch (err) {
        Alert.alert(
          'Error',
          err instanceof Error
            ? err.message
            : 'Failed to update washing machine status.'
        );
      }
    };
    if (outOfOrder) {
      Alert.alert(
        'Mark Out of Order',
        `Mark ${machineName} as out of order?${isInUse ? " This will end the current resident's session." : ''}`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Mark Out of Order',
            style: 'destructive',
            onPress: applyChange,
          },
        ]
      );
      return;
    }
    void applyChange();
  };

  const executeSaveWmCount = async () => {
    if (!propertyId) return;
    try {
      setSavingWm(true);

      const finalizedNames: Record<string, string> = {};
      for (let num = 1; num <= wmCount; num++) {
        const rawName = (wmNames[num] ?? '').trim();
        finalizedNames[String(num)] = rawName || `Washing Machine ${num}`;
      }

      const { data, error } = await supabase.rpc('set_property_wm_count', {
        p_property_id: propertyId,
        p_count: wmCount,
      });
      if (error) throw error;
      if (data && !data.success) throw new Error(data.error);

      try {
        await AsyncStorage.setItem(
          getWmNamesStorageKey(propertyId),
          JSON.stringify(finalizedNames)
        );
      } catch {
        // Non-fatal fallback
      }

      await Promise.all(
        Array.from({ length: wmCount }, (_, idx) => idx + 1).map(async (num) => {
          const machineName = finalizedNames[String(num)];
          const { error: updateErr } = await supabase
            .from('washing_machines')
            .update({ machine_name: machineName })
            .eq('property_id', propertyId)
            .eq('machine_number', num);

          if (updateErr) {
            console.warn(
              `[OwnerSettings] Failed to update name for machine ${num}:`,
              updateErr.message
            );
          }
        })
      );

      onClose();
      showToast(data?.message || `Configured ${wmCount} washing machines.`);
      await loadWmData();
    } catch (err: unknown) {
      Alert.alert(
        'Update Failed',
        extractErrorMessage(err, 'Could not update washing machine capacity.')
      );
    } finally {
      setSavingWm(false);
    }
  };

  const handleSaveWmCount = () => {
    if (!propertyId || savingWm) return;

    if (wmCount < initialWmCount) {
      const removed = initialWmCount - wmCount;
      const message = `Reducing capacity from ${initialWmCount} to ${wmCount} unit${wmCount === 1 ? '' : 's'} will deactivate ${removed} washing machine${removed === 1 ? '' : 's'}. Are you sure you want to continue?`;

      if (Platform.OS === 'web') {
        const confirmed =
          typeof window !== 'undefined' && typeof window.confirm === 'function'
            ? window.confirm(message)
            : true;
        if (confirmed) void executeSaveWmCount();
        return;
      }

      Alert.alert('Reduce Machine Capacity?', message, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reduce & Save',
          style: 'destructive',
          onPress: () => void executeSaveWmCount(),
        },
      ]);
      return;
    }

    void executeSaveWmCount();
  };

  const unitNumbers = Array.from({ length: wmCount }, (_, idx) => idx + 1);

  return (
    <BottomSheetModal
      visible={visible}
      onClose={handleClose}
      title="Washing Machines"
      subtitle={propertyName || 'Active Property'}
      disabled={savingWm}
      maxHeight="88%">
      <View style={styles.wmTabRow}>
        <Pressable
          style={[
            styles.wmTabBtn,
            wmModalTab === 'live' && styles.wmTabBtnActive,
          ]}
          onPress={() => setWmModalTab('live')}>
          <Text
            style={[
              styles.wmTabText,
              wmModalTab === 'live' && styles.wmTabTextActive,
            ]}>
            Live Status ({wmSummary.inUseCount} active)
          </Text>
        </Pressable>
        <Pressable
          style={[
            styles.wmTabBtn,
            wmModalTab === 'configure' && styles.wmTabBtnActive,
          ]}
          onPress={() => setWmModalTab('configure')}>
          <Text
            style={[
              styles.wmTabText,
              wmModalTab === 'configure' && styles.wmTabTextActive,
            ]}>
            Configure ({wmCount})
          </Text>
        </Pressable>
      </View>

      {wmModalTab === 'live' ? (
        <View style={styles.liveWrap}>
          <View style={styles.wmSummaryStrip}>
            <Text style={styles.wmSummaryChipFree}>
              {wmSummary.freeCount} Free
            </Text>
            <Text style={styles.wmSummaryChipBusy}>
              {wmSummary.inUseCount} In Use
            </Text>
            {outOfOrderCount > 0 ? (
              <Text style={styles.wmSummaryChipOff}>
                {outOfOrderCount} Out of Order
              </Text>
            ) : null}
          </View>

          <ScrollView
            style={styles.liveScroll}
            contentContainerStyle={styles.liveScrollContent}
            showsVerticalScrollIndicator={false}>
            {dashboardQuery.isPending && wmUnits.length === 0 ? (
              <View style={styles.loaderPad}>
                <ActivityIndicator
                  size="small"
                  color={OwnerTheme.colors.primary}
                />
              </View>
            ) : wmUnits.length === 0 ? (
              <Text style={styles.stepperHelpText}>
                No washing machine units found. Switch to Configure to set up
                units.
              </Text>
            ) : (
              wmUnits.map((unit) => {
                const isInUse = unit.status === 'in_use';
                const isOff = unit.status === 'out_of_order';
                const isBusy = busyMachineId === unit.id;
                const label =
                  unit.machine_name || `Washing Machine ${unit.machine_number}`;
                return (
                  <View key={unit.id} style={styles.liveUnitCard}>
                    <View style={styles.flexOne}>
                      <Text style={styles.liveUnitTitle}>{label}</Text>
                      <Text style={styles.liveUnitSub}>
                        {isOff
                          ? 'Out of order'
                          : isInUse
                            ? `In use by ${unit.current_resident_name || 'Resident'}${
                                unit.current_resident_room
                                  ? ` (Room ${unit.current_resident_room})`
                                  : ''
                              }`
                            : 'Free and ready'}
                      </Text>
                    </View>
                    <View style={styles.liveUnitActions}>
                      {isInUse ? (
                        <Pressable
                          disabled={isBusy}
                          style={styles.liveUnitBtnWarn}
                          onPress={() => handleOwnerReleaseWm(unit.id, label)}>
                          <Text style={styles.liveUnitBtnWarnText}>Free Up</Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        disabled={isBusy}
                        style={
                          isOff ? styles.liveUnitBtnOk : styles.liveUnitBtnOff
                        }
                        onPress={() =>
                          handleOwnerSetOutOfOrder(
                            unit.id,
                            label,
                            !isOff,
                            isInUse
                          )
                        }>
                        <Text
                          style={
                            isOff
                              ? styles.liveUnitBtnOkText
                              : styles.liveUnitBtnOffText
                          }>
                          {isOff ? 'Mark Working' : 'Out of Order'}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      ) : (
        <>
          <View style={styles.stepperContainer}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Decrease units"
              disabled={wmCount <= 1 || savingWm}
              style={[
                styles.stepperBtn,
                (wmCount <= 1 || savingWm) && styles.stepperBtnDisabled,
              ]}
              onPress={() => setWmCount((prev) => Math.max(1, prev - 1))}>
              <Minus
                size={22}
                color={wmCount <= 1 ? '#CBD5E1' : OwnerTheme.colors.primary}
              />
            </Pressable>

            <View style={styles.stepperCountBox}>
              <Text style={styles.stepperCountText}>{wmCount}</Text>
              <Text style={styles.stepperCountLabel}>
                {wmCount === 1 ? 'Machine Unit' : 'Machine Units'}
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Increase units"
              disabled={wmCount >= 20 || savingWm}
              style={[
                styles.stepperBtn,
                (wmCount >= 20 || savingWm) && styles.stepperBtnDisabled,
              ]}
              onPress={() => {
                setWmCount((prev) => {
                  const next = Math.min(20, prev + 1);
                  setWmNames((prevNames) =>
                    prevNames[next]
                      ? prevNames
                      : { ...prevNames, [next]: `Washing Machine ${next}` }
                  );
                  return next;
                });
              }}>
              <Plus
                size={22}
                color={wmCount >= 20 ? '#CBD5E1' : OwnerTheme.colors.primary}
              />
            </Pressable>
          </View>

          <Text style={styles.machineNamesLabel}>Machine Names</Text>
          <ScrollView
            style={styles.machineNamesScroll}
            contentContainerStyle={styles.machineNamesList}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator>
            {unitNumbers.map((num) => (
              <View key={num} style={styles.machineNameRow}>
                <View style={styles.machineNumberPill}>
                  <Text style={styles.machineNumberText}>#{num}</Text>
                </View>
                <TextInput
                  style={styles.machineNameInput}
                  value={wmNames[num] ?? `Washing Machine ${num}`}
                  onChangeText={(val) =>
                    setWmNames((prev) => ({ ...prev, [num]: val }))
                  }
                  placeholder={`Washing Machine ${num}`}
                  placeholderTextColor={OwnerTheme.colors.textMuted}
                  editable={!savingWm}
                  maxLength={40}
                />
              </View>
            ))}
          </ScrollView>

          <View style={styles.modalActionsRow}>
            <Pressable
              accessibilityRole="button"
              style={styles.modalCancelBtn}
              disabled={savingWm}
              onPress={handleClose}>
              <Text style={styles.modalCancelBtnText}>Cancel</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              style={[
                styles.modalSaveBtn,
                savingWm && styles.modalSaveBtnDisabled,
              ]}
              disabled={savingWm}
              onPress={handleSaveWmCount}>
              {savingWm ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.modalSaveBtnText}>Save Capacity</Text>
              )}
            </Pressable>
          </View>
        </>
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
  liveWrap: { gap: 10 },
  liveScroll: { maxHeight: 300 },
  liveScrollContent: { gap: 8 },
  loaderPad: { padding: 20, alignItems: 'center' },
  stepperHelpText: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
    marginVertical: 10,
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: OwnerTheme.radius.card,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    paddingVertical: 14,
    paddingHorizontal: 20,
    marginVertical: 8,
    gap: 24,
  },
  stepperBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: OwnerTheme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  stepperBtnDisabled: {
    borderColor: '#E2E8F0',
    backgroundColor: '#F1F5F9',
    shadowOpacity: 0,
    elevation: 0,
  },
  stepperCountBox: { alignItems: 'center', minWidth: 90 },
  stepperCountText: {
    fontSize: 34,
    fontWeight: '800',
    color: OwnerTheme.colors.textPrimary,
  },
  stepperCountLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
    marginTop: 2,
  },
  machineNamesLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: OwnerTheme.colors.textSecondary,
    marginTop: 10,
    marginBottom: 6,
  },
  machineNamesScroll: { maxHeight: 200 },
  machineNamesList: { gap: 8, paddingBottom: 4 },
  machineNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  machineNumberPill: {
    width: 34,
    height: 40,
    borderRadius: OwnerTheme.radius.sm,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  machineNumberText: {
    fontSize: 12,
    fontWeight: '700',
    color: OwnerTheme.colors.textSecondary,
  },
  machineNameInput: {
    flex: 1,
    height: 40,
    borderRadius: OwnerTheme.radius.sm,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    paddingHorizontal: 12,
    fontSize: 14,
    color: OwnerTheme.colors.textPrimary,
    backgroundColor: '#FAFAFA',
  },
  modalActionsRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: OwnerTheme.radius.md,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
  },
  modalSaveBtn: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: OwnerTheme.radius.md,
    backgroundColor: OwnerTheme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveBtnDisabled: { opacity: 0.65 },
  modalSaveBtnText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  wmTabRow: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    padding: 3,
    marginBottom: 12,
    gap: 4,
  },
  wmTabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  wmTabBtnActive: { backgroundColor: '#FFFFFF' },
  wmTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
  },
  wmTabTextActive: {
    color: OwnerTheme.colors.primary,
    fontWeight: '700',
  },
  wmSummaryStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  wmSummaryChipFree: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803D',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  wmSummaryChipBusy: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B45309',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  wmSummaryChipOff: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B91C1C',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  liveUnitCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  liveUnitTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  liveUnitSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  liveUnitActions: { flexDirection: 'row', gap: 8 },
  liveUnitBtnWarn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  liveUnitBtnWarnText: { fontSize: 12, fontWeight: '700', color: '#B45309' },
  liveUnitBtnOff: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  liveUnitBtnOffText: { fontSize: 12, fontWeight: '700', color: '#B91C1C' },
  liveUnitBtnOk: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  liveUnitBtnOkText: { fontSize: 12, fontWeight: '700', color: '#15803D' },
});
