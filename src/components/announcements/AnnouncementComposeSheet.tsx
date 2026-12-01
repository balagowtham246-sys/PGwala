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
  Bell,
  Building2,
  MessageCircle,
  Send,
  Users,
} from 'lucide-react-native';

import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { ErrorState, PrimaryButton } from '@/components/ui/owner';
import { OwnerTheme } from '@/constants/theme';
import { triggerSelectionHaptic } from '@/lib/haptics';
import {
  AnnouncementAudience,
  AnnouncementChannel,
  AnnouncementRoomOption,
} from '@/services/announcements.service';

export interface AnnouncementComposeSheetProps {
  visible: boolean;
  propertyName?: string;
  sending: boolean;
  audience: AnnouncementAudience;
  residentsCount: number;
  rooms: AnnouncementRoomOption[];
  loadingTargets: boolean;
  effectiveRoomNumber: string | null;
  channel: AnnouncementChannel;
  title: string;
  message: string;
  formError: string | null;
  sendButtonLabel: string;
  onClose: () => void;
  onSelectAudience: (next: AnnouncementAudience) => void;
  onSelectRoom: (roomNumber: string) => void;
  onSelectChannel: (next: AnnouncementChannel) => void;
  onChangeTitle: (val: string) => void;
  onChangeMessage: (val: string) => void;
  onSend: () => void;
}

export function AnnouncementComposeSheet({
  visible,
  propertyName,
  sending,
  audience,
  residentsCount,
  rooms,
  loadingTargets,
  effectiveRoomNumber,
  channel,
  title,
  message,
  formError,
  sendButtonLabel,
  onClose,
  onSelectAudience,
  onSelectRoom,
  onSelectChannel,
  onChangeTitle,
  onChangeMessage,
  onSend,
}: AnnouncementComposeSheetProps) {
  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      title="Broadcast Notice"
      subtitle={propertyName || 'Notify residents'}
      disabled={sending}
      maxHeight="90%">
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.sheetScrollContent}>
        {/* Audience Selector */}
        <Text style={styles.fieldLabel}>Audience</Text>
        <View style={styles.toggleRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: audience === 'all' }}
            onPress={() => {
              triggerSelectionHaptic();
              onSelectAudience('all');
            }}
            style={[
              styles.togglePill,
              audience === 'all' && styles.togglePillActive,
            ]}>
            <Users
              size={15}
              color={
                audience === 'all'
                  ? OwnerTheme.colors.primary
                  : OwnerTheme.colors.textSecondary
              }
            />
            <Text
              style={[
                styles.togglePillText,
                audience === 'all' && styles.togglePillTextActive,
              ]}>
              All residents ({residentsCount})
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: audience === 'room' }}
            onPress={() => {
              triggerSelectionHaptic();
              onSelectAudience('room');
            }}
            style={[
              styles.togglePill,
              audience === 'room' && styles.togglePillActive,
            ]}>
            <Building2
              size={15}
              color={
                audience === 'room'
                  ? OwnerTheme.colors.primary
                  : OwnerTheme.colors.textSecondary
              }
            />
            <Text
              style={[
                styles.togglePillText,
                audience === 'room' && styles.togglePillTextActive,
              ]}>
              Single room
            </Text>
          </Pressable>
        </View>

        {/* Room Chips when Single room is active */}
        {audience === 'room' && (
          <View style={styles.roomPickerBox}>
            <Text style={styles.roomPickerLabel}>Select Room</Text>
            {loadingTargets && rooms.length === 0 ? (
              <Text style={styles.inlineHint}>Loading rooms...</Text>
            ) : rooms.length === 0 ? (
              <Text style={styles.inlineHint}>
                No active rooms found for this property yet.
              </Text>
            ) : (
              <View style={styles.roomChipsWrap}>
                {rooms.map((room) => {
                  const isSelected = effectiveRoomNumber === room.roomNumber;
                  return (
                    <Pressable
                      key={room.roomNumber}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      onPress={() => {
                        triggerSelectionHaptic();
                        onSelectRoom(room.roomNumber);
                      }}
                      style={[
                        styles.roomChip,
                        isSelected && styles.roomChipActive,
                      ]}>
                      <Text
                        style={[
                          styles.roomChipText,
                          isSelected && styles.roomChipTextActive,
                        ]}>
                        {`${room.label} (${room.residentCount})`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        )}

        {/* Channel Selector */}
        <Text style={[styles.fieldLabel, styles.spacedLabel]}>
          Delivery Channel
        </Text>
        <View style={styles.toggleRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: channel === 'push' }}
            onPress={() => {
              triggerSelectionHaptic();
              onSelectChannel('push');
            }}
            style={[
              styles.togglePill,
              channel === 'push' && styles.togglePillActive,
            ]}>
            <Bell
              size={15}
              color={
                channel === 'push'
                  ? OwnerTheme.colors.primary
                  : OwnerTheme.colors.textSecondary
              }
            />
            <Text
              style={[
                styles.togglePillText,
                channel === 'push' && styles.togglePillTextActive,
              ]}>
              Push notification
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: channel === 'whatsapp' }}
            onPress={() => {
              triggerSelectionHaptic();
              onSelectChannel('whatsapp');
            }}
            style={[
              styles.togglePill,
              channel === 'whatsapp' && styles.togglePillActive,
            ]}>
            <MessageCircle
              size={15}
              color={
                channel === 'whatsapp'
                  ? OwnerTheme.colors.primary
                  : OwnerTheme.colors.textSecondary
              }
            />
            <Text
              style={[
                styles.togglePillText,
                channel === 'whatsapp' && styles.togglePillTextActive,
              ]}>
              WhatsApp
            </Text>
          </Pressable>
        </View>

        {/* Title Input */}
        <Text style={[styles.fieldLabel, styles.spacedLabel]}>Title *</Text>
        <TextInput
          style={styles.input}
          value={title}
          onChangeText={onChangeTitle}
          placeholder="e.g., Water Tank Cleaning Tomorrow"
          placeholderTextColor={OwnerTheme.colors.textMuted}
          maxLength={120}
          returnKeyType="next"
          editable={!sending}
        />

        {/* Message Input */}
        <Text style={[styles.fieldLabel, styles.messageLabel]}>Message *</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={message}
          onChangeText={onChangeMessage}
          placeholder="Write your notice for residents..."
          placeholderTextColor={OwnerTheme.colors.textMuted}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
          maxLength={1000}
          editable={!sending}
        />

        {formError && <ErrorState message={formError} style={styles.formError} />}

        <PrimaryButton
          label={sendButtonLabel}
          icon={channel === 'push' ? Send : MessageCircle}
          loading={sending}
          disabled={sending}
          onPress={onSend}
          style={styles.sendBtn}
        />
      </ScrollView>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  sheetScrollContent: {
    paddingBottom: 12,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
    marginBottom: 6,
  },
  spacedLabel: {
    marginTop: 14,
  },
  messageLabel: {
    marginTop: 12,
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  togglePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: OwnerTheme.radius.md,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    backgroundColor: OwnerTheme.colors.surfaceElevated,
  },
  togglePillActive: {
    borderColor: OwnerTheme.colors.primary,
    backgroundColor: OwnerTheme.colors.primaryLight,
  },
  togglePillText: {
    fontSize: 13,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
  },
  togglePillTextActive: {
    color: OwnerTheme.colors.primaryDark,
  },
  roomPickerBox: {
    marginTop: 10,
    padding: 12,
    borderRadius: OwnerTheme.radius.md,
    backgroundColor: OwnerTheme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.borderLight,
  },
  roomPickerLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  roomChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  roomChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: OwnerTheme.radius.full,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    backgroundColor: OwnerTheme.colors.surface,
  },
  roomChipActive: {
    borderColor: OwnerTheme.colors.primary,
    backgroundColor: OwnerTheme.colors.primaryLight,
  },
  roomChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
  },
  roomChipTextActive: {
    color: OwnerTheme.colors.primaryDark,
    fontWeight: '700',
  },
  inlineHint: {
    fontSize: 12,
    color: OwnerTheme.colors.textSecondary,
    lineHeight: 17,
  },
  input: {
    backgroundColor: OwnerTheme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    borderRadius: OwnerTheme.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: OwnerTheme.colors.textPrimary,
  },
  textArea: {
    minHeight: 100,
    paddingTop: 10,
  },
  formError: {
    marginTop: 10,
    marginBottom: 0,
  },
  sendBtn: {
    marginTop: 14,
  },
});
