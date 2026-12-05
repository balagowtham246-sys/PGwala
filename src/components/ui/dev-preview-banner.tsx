import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Eye, X } from 'lucide-react-native';

import { useDevPreview } from '@/context/dev-preview-context';
import { formatRoomLabel } from '@/lib/ux-utils';

/**
 * Sticky top banner shown only when an allowlisted admin/developer is actively
 * previewing a Resident, Warden, or Join-PG screen in read-only mode.
 */
export function DevPreviewBanner() {
  const insets = useSafeAreaInsets();
  const {
    isReadOnlyPreview,
    previewPersona,
    selectedPreviewResident,
    previewPropertyName,
    exitDevPreview,
  } = useDevPreview();

  if (!isReadOnlyPreview) return null;

  const targetSummary =
    previewPersona === 'warden'
      ? `Warden · ${previewPropertyName || 'Selected PG'}`
      : selectedPreviewResident
        ? `${selectedPreviewResident.full_name} · ${formatRoomLabel(
            selectedPreviewResident.room_number
          )}`
        : `Resident · ${previewPropertyName || 'Empty State'}`;

  return (
    <View
      style={[
        styles.container,
        { paddingTop: Math.max(insets.top, 8) + 2 },
      ]}>
      <View style={styles.leftRow}>
        <View style={styles.badge}>
          <Eye size={12} color="#FDE68A" />
          <Text style={styles.badgeText}>READ-ONLY</Text>
        </View>
        <Text style={styles.summaryText} numberOfLines={1}>
          {targetSummary}
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Exit Developer Preview and return to Developer Monitor"
        hitSlop={8}
        style={({ pressed }) => [
          styles.exitBtn,
          pressed && styles.exitBtnPressed,
        ]}
        onPress={() => exitDevPreview(true)}>
        <X size={13} color="#0F172A" />
        <Text style={styles.exitBtnText}>Exit</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#0F172A',
    borderBottomWidth: 1.5,
    borderBottomColor: '#F59E0B',
    paddingHorizontal: 14,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  leftRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.45)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FDE68A',
    letterSpacing: 0.4,
  },
  summaryText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#F8FAFC',
  },
  exitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FBBF24',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  exitBtnPressed: {
    opacity: 0.78,
  },
  exitBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0F172A',
  },
});
