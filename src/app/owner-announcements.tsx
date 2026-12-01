import { AnnouncementComposeSheet } from '@/components/announcements/AnnouncementComposeSheet';
import { WhatsAppRecipientsCard } from '@/components/announcements/WhatsAppRecipientsCard';
import { DarkSlateHeroCard } from '@/components/ui/dark-slate-hero-card';
import { FloatingActionPill } from '@/components/ui/floating-action-pill';
import { useFocusEffect } from 'expo-router';
import {
  Building2,
  CheckCircle2,
  Megaphone,
  Trash2,
} from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  EmptyState,
  ErrorState,
  LoadingState,
  OwnerHeader,
  SectionHeader,
  StatusBadge,
} from '@/components/ui/owner';
import { OwnerTheme } from '@/constants/theme';
import { useAuth } from '@/context/auth-context';
import { useProperty } from '@/context/property-context';
import { extractErrorMessage } from '@/lib/error-utils';
import { triggerSuccessHaptic } from '@/lib/haptics';
import { broadcastPropertySync } from '@/lib/realtime-sync';
import { supabase } from '@/lib/supabase';
import { formatGateEventTimestamp, formatRoomLabel } from '@/lib/ux-utils';
import {
  AnnouncementAudience,
  AnnouncementChannel,
  AnnouncementItem,
  AnnouncementRecipient,
  AnnouncementRoomOption,
  fetchAnnouncements,
  fetchAnnouncementTargets,
  sendAnnouncement,
  SendAnnouncementResult,
  WhatsAppRecipientLink,
} from '@/services/announcements.service';

interface PushConfirmationBanner {
  title: string;
  recipientCount: number;
  pushDeliveredVia: SendAnnouncementResult['pushDeliveredVia'];
}

interface WhatsAppShareState {
  title: string;
  recipientCount: number;
  whatsappMessage: string;
  whatsappRecipients: WhatsAppRecipientLink[];
}

export default function OwnerAnnouncementsScreen() {
  const { user } = useAuth();
  const { selectedProperty, selectedPropertyId, loadingProperties } =
    useProperty();

  // Compose state
  const [audience, setAudience] = useState<AnnouncementAudience>('all');
  const [selectedRoom, setSelectedRoom] = useState<string | null>(null);
  const [channel, setChannel] = useState<AnnouncementChannel>('push');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [composeVisible, setComposeVisible] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Post-send feedback state
  const [pushBanner, setPushBanner] = useState<PushConfirmationBanner | null>(
    null
  );
  const [whatsappState, setWhatsappState] = useState<WhatsAppShareState | null>(
    null
  );

  // Targets & History state
  const [residents, setResidents] = useState<AnnouncementRecipient[]>([]);
  const [rooms, setRooms] = useState<AnnouncementRoomOption[]>([]);
  const [loadingTargets, setLoadingTargets] = useState(false);

  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const targetsSeqRef = useRef(0);
  const historySeqRef = useRef(0);

  const loadTargets = useCallback(async (propertyId: string) => {
    const seq = ++targetsSeqRef.current;
    setLoadingTargets(true);
    const res = await fetchAnnouncementTargets(propertyId);
    if (seq !== targetsSeqRef.current) return;

    if (res.ok) {
      setResidents(res.data.residents);
      setRooms(res.data.rooms);
    }
    setLoadingTargets(false);
  }, []);

  const loadHistory = useCallback(
    async (propertyId: string, forceRefresh = false) => {
      const seq = ++historySeqRef.current;
      if (!forceRefresh) {
        setLoadingHistory(true);
      }

      const res = await fetchAnnouncements(propertyId, { forceRefresh });
      if (seq !== historySeqRef.current) return;

      if (res.ok) {
        setAnnouncements(res.data);
        setHistoryError(null);
      } else {
        setHistoryError(res.error.message);
      }
      setLoadingHistory(false);
      setRefreshing(false);
    },
    []
  );

  const refreshAll = useCallback(
    async (forceRefresh: boolean) => {
      if (!selectedPropertyId) {
        setResidents([]);
        setRooms([]);
        setAnnouncements([]);
        setHistoryError(null);
        setLoadingTargets(false);
        setLoadingHistory(false);
        setRefreshing(false);
        return;
      }

      await Promise.all([
        loadTargets(selectedPropertyId),
        loadHistory(selectedPropertyId, forceRefresh),
      ]);
    },
    [selectedPropertyId, loadTargets, loadHistory]
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const timer = setTimeout(() => {
        if (active) {
          void refreshAll(false);
        }
      }, 0);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }, [refreshAll])
  );

  const handleRefresh = useCallback(() => {
    if (!selectedPropertyId) return;
    setRefreshing(true);
    void refreshAll(true);
  }, [selectedPropertyId, refreshAll]);

  const effectiveRoomNumber = useMemo(() => {
    if (audience !== 'room') return null;
    if (selectedRoom && rooms.some((r) => r.roomNumber === selectedRoom)) {
      return selectedRoom;
    }
    return rooms[0]?.roomNumber ?? null;
  }, [audience, rooms, selectedRoom]);

  const recipientCount = useMemo(() => {
    if (audience === 'all') return residents.length;
    if (!effectiveRoomNumber) return 0;
    return (
      rooms.find((r) => r.roomNumber === effectiveRoomNumber)?.residentCount ??
      0
    );
  }, [audience, residents.length, effectiveRoomNumber, rooms]);

  const whatsappRecipientsWithPhone = useMemo(() => {
    if (!whatsappState) return [];
    return whatsappState.whatsappRecipients.filter((r) => Boolean(r.url));
  }, [whatsappState]);

  const handleSend = async () => {
    if (sending || !selectedPropertyId || !user?.id) return;
    setFormError(null);

    if (!title.trim()) {
      setFormError('Please enter an announcement title.');
      return;
    }
    if (!message.trim()) {
      setFormError('Please write the announcement message.');
      return;
    }
    if (audience === 'room' && !effectiveRoomNumber) {
      setFormError('Please select a room for this announcement.');
      return;
    }

    setSending(true);
    try {
      const res = await sendAnnouncement({
        propertyId: selectedPropertyId,
        propertyName: selectedProperty?.name || 'PGwala Property',
        ownerId: user.id,
        title,
        message,
        audience,
        roomNumber: audience === 'room' ? effectiveRoomNumber : null,
        channel,
      });

      if (!res.ok) {
        setFormError(res.error.message);
        return;
      }

      triggerSuccessHaptic();
      broadcastPropertySync('food', selectedPropertyId);
      setTitle('');
      setMessage('');

      if (channel === 'push') {
        setWhatsappState(null);
        setPushBanner({
          title: res.data.item.title,
          recipientCount: res.data.item.recipientCount,
          pushDeliveredVia: res.data.pushDeliveredVia,
        });
      } else {
        setPushBanner(null);
        setWhatsappState({
          title: res.data.item.title,
          recipientCount: res.data.item.recipientCount,
          whatsappMessage: res.data.whatsappMessage,
          whatsappRecipients: res.data.whatsappRecipients,
        });

        try {
          await Share.share({ message: res.data.whatsappMessage });
        } catch {
          // User dismissed or share sheet unavailable; action section remains visible below
        }
      }

      await loadHistory(selectedPropertyId, true);
      setComposeVisible(false);
    } finally {
      setSending(false);
    }
  };

  const handleOpenWhatsAppGroupShare = async () => {
    if (!whatsappState) return;
    const encoded = encodeURIComponent(whatsappState.whatsappMessage);
    const waUrl = `https://wa.me/?text=${encoded}`;
    try {
      const supported = await Linking.canOpenURL(waUrl);
      if (supported) {
        await Linking.openURL(waUrl);
        return;
      }
      await Share.share({ message: whatsappState.whatsappMessage });
    } catch (err) {
      Alert.alert(
        'WhatsApp Unavailable',
        extractErrorMessage(err, 'Could not open WhatsApp.')
      );
    }
  };

  const handleShareBroadcastAgain = async () => {
    if (!whatsappState) return;
    try {
      await Share.share({ message: whatsappState.whatsappMessage });
    } catch (err) {
      Alert.alert(
        'Share Unavailable',
        extractErrorMessage(err, 'Could not open share sheet.')
      );
    }
  };

  const handleOpenWhatsAppRecipient = async (
    recipient: WhatsAppRecipientLink
  ) => {
    if (!recipient.url) return;
    try {
      await Linking.openURL(recipient.url);
    } catch {
      Alert.alert(
        'Could Not Open WhatsApp',
        `Unable to open WhatsApp chat for ${recipient.fullName}.`
      );
    }
  };

  const sendButtonLabel =
    channel === 'push'
      ? `Send Push Notice (${recipientCount} ${recipientCount === 1 ? 'resident' : 'residents'})`
      : `Send via WhatsApp (${recipientCount} ${recipientCount === 1 ? 'resident' : 'residents'})`;

  const handleDeleteAnnouncement = useCallback((item: AnnouncementItem) => {
    Alert.alert(
      'Delete Announcement?',
      `Remove "${item.title}" from announcement history?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const { error } = await supabase
                .from('announcements')
                .delete()
                .eq('id', item.id);
              if (error) throw error;
              setAnnouncements((prev) => prev.filter((a) => a.id !== item.id));
            } catch (err: unknown) {
              Alert.alert(
                'Delete Failed',
                extractErrorMessage(err, 'Could not delete announcement.')
              );
            }
          },
        },
      ]
    );
  }, []);

  const renderAnnouncementItem = useCallback(
    ({ item }: { item: AnnouncementItem }) => {
      const audienceLabel =
        item.audience === 'room' && item.roomNumber
          ? formatRoomLabel(item.roomNumber)
          : 'All residents';
      const channelLabel = item.channel === 'whatsapp' ? 'WhatsApp' : 'Push';
      const timeLabel = formatGateEventTimestamp(item.createdAt);

      return (
        <View style={styles.historyCard}>
          <View style={styles.historyTopRow}>
            <Text style={styles.historyTitle}>{item.title}</Text>
            <View style={styles.historyTopRight}>
              {timeLabel ? (
                <Text style={styles.historyTimestamp}>{timeLabel}</Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Delete announcement ${item.title}`}
                hitSlop={8}
                onPress={() => handleDeleteAnnouncement(item)}>
                <Trash2 size={14} color={OwnerTheme.colors.danger} />
              </Pressable>
            </View>
          </View>

          <Text style={styles.historyMessage}>{item.message}</Text>

          <View style={styles.historyMetaRow}>
            <View style={styles.badgesWrap}>
              <StatusBadge
                label={audienceLabel}
                variant={item.audience === 'room' ? 'info' : 'neutral'}
                size="sm"
              />
              <StatusBadge
                label={channelLabel}
                variant={item.channel === 'whatsapp' ? 'success' : 'info'}
                size="sm"
              />
            </View>
            <Text style={styles.historyRecipientCount}>
              {`${item.recipientCount} ${
                item.recipientCount === 1 ? 'recipient' : 'recipients'
              }`}
            </Text>
          </View>
        </View>
      );
    },
    [handleDeleteAnnouncement]
  );

  const announcementKeyExtractor = useCallback(
    (item: AnnouncementItem) => item.id,
    []
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <OwnerHeader
        title="Announcements"
        subtitle={selectedProperty?.name}
        showBack
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {loadingProperties && !selectedPropertyId ? (
          <View style={styles.scrollContent}>
            <LoadingState message="Loading property..." />
          </View>
        ) : !selectedPropertyId ? (
          <View style={styles.scrollContent}>
            <EmptyState
              icon={Building2}
              title="No Property Selected"
              description="Select or add a PG property to broadcast announcements to your residents."
            />
          </View>
        ) : (
          <FlatList
            data={
              loadingHistory && announcements.length === 0 ? [] : announcements
            }
            keyExtractor={announcementKeyExtractor}
            renderItem={renderAnnouncementItem}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            initialNumToRender={10}
            maxToRenderPerBatch={10}
            windowSize={7}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={handleRefresh}
                colors={[OwnerTheme.colors.primary]}
              />
            }
            ListHeaderComponent={
              <View style={styles.historyList}>
                <DarkSlateHeroCard
                  eyebrow="BROADCAST CENTER"
                  title={selectedProperty?.name || 'PG Announcements'}
                  subtitle="Push alerts & WhatsApp drafts for residents"
                  badgeLabel={`${announcements.length} sent`}
                  badgeTone="info"
                  style={styles.heroCardSpacing}
                />

                {pushBanner && (
                  <View style={styles.confirmationBanner}>
                    <CheckCircle2
                      size={18}
                      color={OwnerTheme.colors.success}
                      style={styles.confirmationIcon}
                    />
                    <View style={styles.confirmationTextCol}>
                      <Text style={styles.confirmationTitle}>
                        {`Sent "${pushBanner.title}" to ${pushBanner.recipientCount} ${
                          pushBanner.recipientCount === 1
                            ? 'resident'
                            : 'residents'
                        }`}
                      </Text>
                      {pushBanner.pushDeliveredVia === 'local_fallback' && (
                        <Text style={styles.fallbackNote}>
                          Saved with local fallback: remote push delivery is
                          unavailable right now, so live device push
                          notifications could not be dispatched.
                        </Text>
                      )}
                    </View>
                  </View>
                )}

                {whatsappState && (
                  <WhatsAppRecipientsCard
                    recipientCount={whatsappState.recipientCount}
                    recipientsWithPhone={whatsappRecipientsWithPhone}
                    onOpenRecipient={(r) => void handleOpenWhatsAppRecipient(r)}
                    onShareGroup={() => void handleOpenWhatsAppGroupShare()}
                    onShareOtherApps={() => void handleShareBroadcastAgain()}
                  />
                )}

                <SectionHeader
                  title="Announcement History"
                  meta={
                    announcements.length > 0
                      ? `${announcements.length}`
                      : undefined
                  }
                  style={styles.sectionHeaderSpacing}
                />

                {historyError && announcements.length > 0 && (
                  <ErrorState
                    message={historyError}
                    onRetry={() => void loadHistory(selectedPropertyId, true)}
                  />
                )}
              </View>
            }
            ListEmptyComponent={
              loadingHistory ? (
                <LoadingState message="Loading announcement history..." />
              ) : historyError ? (
                <ErrorState
                  message={historyError}
                  onRetry={() => void loadHistory(selectedPropertyId, true)}
                />
              ) : (
                <EmptyState
                  icon={Megaphone}
                  title="No announcements yet"
                  description="Tap New Notice below to broadcast your first update to residents."
                  actionLabel="+ New Notice"
                  onAction={() => setComposeVisible(true)}
                />
              )
            }
          />
        )}
      </KeyboardAvoidingView>

      {Boolean(selectedPropertyId) && (
        <FloatingActionPill
          label="New Notice"
          icon={Megaphone}
          onPress={() => setComposeVisible(true)}
        />
      )}

      <AnnouncementComposeSheet
        visible={composeVisible}
        propertyName={selectedProperty?.name}
        sending={sending}
        audience={audience}
        residentsCount={residents.length}
        rooms={rooms}
        loadingTargets={loadingTargets}
        effectiveRoomNumber={effectiveRoomNumber}
        channel={channel}
        title={title}
        message={message}
        formError={formError}
        sendButtonLabel={sendButtonLabel}
        onClose={() => setComposeVisible(false)}
        onSelectAudience={(next) => {
          setAudience(next);
          if (next === 'room' && !selectedRoom && rooms[0]) {
            setSelectedRoom(rooms[0].roomNumber);
          }
          setFormError(null);
        }}
        onSelectRoom={(roomNum) => {
          setSelectedRoom(roomNum);
          setFormError(null);
        }}
        onSelectChannel={setChannel}
        onChangeTitle={(val) => {
          setTitle(val);
          if (formError) setFormError(null);
        }}
        onChangeMessage={(val) => {
          setMessage(val);
          if (formError) setFormError(null);
        }}
        onSend={() => void handleSend()}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: OwnerTheme.colors.background,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    padding: OwnerTheme.spacing.lg,
    gap: 14,
    paddingBottom: 32,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  heroCardSpacing: {
    marginBottom: 4,
  },
  sectionHeaderSpacing: {
    marginTop: 6,
    marginBottom: 4,
  },
  confirmationBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: OwnerTheme.colors.successLight,
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: OwnerTheme.radius.md,
    padding: 12,
  },
  confirmationIcon: {
    marginTop: 1,
  },
  confirmationTextCol: {
    flex: 1,
    gap: 4,
  },
  confirmationTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: OwnerTheme.colors.success,
  },
  fallbackNote: {
    fontSize: 12,
    color: OwnerTheme.colors.textPrimary,
    lineHeight: 17,
  },
  historyList: {
    gap: 10,
  },
  historyCard: {
    backgroundColor: OwnerTheme.colors.card,
    borderRadius: OwnerTheme.radius.card,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    padding: 14,
    gap: 8,
    ...OwnerTheme.shadow,
  },
  historyTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  historyTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  historyTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: OwnerTheme.colors.textPrimary,
  },
  historyTimestamp: {
    fontSize: 11,
    fontWeight: '500',
    color: OwnerTheme.colors.textMuted,
    marginTop: 2,
  },
  historyMessage: {
    fontSize: 13,
    lineHeight: 19,
    color: OwnerTheme.colors.textSecondary,
  },
  historyMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  badgesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  historyRecipientCount: {
    fontSize: 12,
    fontWeight: '600',
    color: OwnerTheme.colors.textMuted,
  },
});
