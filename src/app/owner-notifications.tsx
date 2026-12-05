import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import {
  Bell,
  CheckCircle2,
  Moon,
  Send,
  Smartphone,
} from 'lucide-react-native';

import { OwnerTheme } from '@/constants/theme';
import { useAuth } from '@/context/auth-context';
import { useToast } from '@/context/toast-context';
import { extractErrorMessage } from '@/lib/error-utils';
import {
  registerForPushNotifications,
  unregisterPushToken,
} from '@/lib/push-notifications';
import {
  DEFAULT_OWNER_NOTIFICATION_PREFERENCES,
  fetchOwnerNotificationPreferences,
  QUIET_HOURS_PRESETS,
  saveOwnerNotificationPreferences,
  type OwnerNotificationPreferences,
} from '@/services/owner-notifications.service';
import {
  HIGH_CONTRAST_SWITCH_COLORS,
  OwnerHeader,
  PrimaryButton,
  SWITCH_THUMB_COLOR,
} from '@/components/ui/owner';

export default function OwnerNotificationsScreen() {
  const { session } = useAuth();
  const { showToast } = useToast();
  const ownerId = session?.user?.id ?? null;

  const [prefs, setPrefs] = useState<OwnerNotificationPreferences>(
    DEFAULT_OWNER_NOTIFICATION_PREFERENCES
  );
  const [permissionStatus, setPermissionStatus] = useState<string>('checking');
  const [savedNotice, setSavedNotice] = useState(false);
  const [testingNotif, setTestingNotif] = useState(false);
  const [testNotice, setTestNotice] = useState<string | null>(null);
  const saveSeqRef = useRef(0);
  const prefsRef = useRef<OwnerNotificationPreferences>(
    DEFAULT_OWNER_NOTIFICATION_PREFERENCES
  );

  useEffect(() => {
    let active = true;
    (async () => {
      if (Platform.OS === 'web') {
        if (active) setPermissionStatus('unavailable');
      } else {
        try {
          const perm = await Notifications.getPermissionsAsync();
          if (active) setPermissionStatus(perm.status);
        } catch {
          if (active) setPermissionStatus('unknown');
        }
      }

      if (!ownerId) return;
      const res = await fetchOwnerNotificationPreferences(ownerId);
      if (active && res.ok) {
        prefsRef.current = res.data;
        setPrefs(res.data);
      }
    })();
    return () => {
      active = false;
    };
  }, [ownerId]);

  useEffect(() => {
    if (!savedNotice) return;
    const timer = setTimeout(() => setSavedNotice(false), 2000);
    return () => clearTimeout(timer);
  }, [savedNotice]);

  const persistPreferences = async (
    next: OwnerNotificationPreferences,
    previous: OwnerNotificationPreferences,
    seq: number
  ) => {
    if (!ownerId) return;

    if (next.pushEnabled !== previous.pushEnabled) {
      if (next.pushEnabled) {
        await registerForPushNotifications().catch(() => {});
        if (Platform.OS !== 'web') {
          const perm = await Notifications.getPermissionsAsync().catch(() => null);
          if (perm && seq === saveSeqRef.current) {
            setPermissionStatus(perm.status);
          }
        }
      } else {
        await unregisterPushToken().catch(() => {});
      }
    }

    const res = await saveOwnerNotificationPreferences(ownerId, next);
    if (seq !== saveSeqRef.current) return;

    if (res.ok) {
      setSavedNotice(true);
    } else {
      prefsRef.current = previous;
      setPrefs(previous);
      showToast(res.error.message);
    }
  };

  const updatePrefs = (patch: Partial<OwnerNotificationPreferences>) => {
    const previous = prefsRef.current;
    const next: OwnerNotificationPreferences = {
      ...previous,
      ...patch,
    };
    prefsRef.current = next;
    setPrefs(next);
    const seq = ++saveSeqRef.current;
    void persistPreferences(next, previous, seq);
  };

  const handleSendTestNotification = async () => {
    if (testingNotif) return;
    setTestingNotif(true);
    setTestNotice(null);

    try {
      if (Platform.OS === 'web') {
        const msg =
          'Local push notifications are unavailable on web browsers. On Android and iOS devices, PGwala triggers a live alert banner here.';
        setTestNotice(msg);
        showToast('Local push notifications are unavailable on web browsers.');
        return;
      }

      const existing = await Notifications.getPermissionsAsync();
      let finalStatus = existing.status;
      if (finalStatus !== 'granted') {
        const requested = await Notifications.requestPermissionsAsync();
        finalStatus = requested.status;
      }

      if (finalStatus !== 'granted') {
        const deniedMsg =
          'Notification permissions are denied. Please enable notifications for PGwala in your device settings to test alerts.';
        setTestNotice(deniedMsg);
        Alert.alert('Permission Required', deniedMsg);
        return;
      }

      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });

      if (Platform.OS === 'android') {
        try {
          await Notifications.setNotificationChannelAsync('owner-alerts', {
            name: 'Owner Alerts',
            importance: 4, // AndroidImportance.HIGH === 4
          });
        } catch (channelErr) {
          console.warn('[OwnerNotifications] Channel setup skipped:', channelErr);
        }
      }

      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'PGwala Test Alert',
          body: 'Resident Departure Alert: Arun Kumar (Room 101) checked OUT.',
          sound: true,
        },
        trigger: null,
      });

      setTestNotice('Test notification triggered on this device.');
    } catch (err: unknown) {
      const msg = extractErrorMessage(
        err,
        'Could not trigger test notification on this device.'
      );
      setTestNotice(msg);
      Alert.alert('Notification Test Failed', msg);
    } finally {
      setTestingNotif(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <OwnerHeader
        title="Notification Settings"
        subtitle="Manage gate alerts and operational notifications"
        showBack
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {savedNotice && (
          <View style={styles.savedBanner}>
            <CheckCircle2 size={16} color={OwnerTheme.colors.success} />
            <Text style={styles.savedBannerText}>Preferences saved</Text>
          </View>
        )}

        {/* Push Delivery Section */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Bell size={18} color={OwnerTheme.colors.primary} />
            <Text style={styles.cardTitle}>Push Notifications</Text>
          </View>
          <Text style={styles.cardDescription}>
            Device permission status:{' '}
            {permissionStatus === 'granted'
              ? 'Allowed'
              : permissionStatus === 'denied'
                ? 'Denied (enable in device settings)'
                : permissionStatus === 'unavailable'
                  ? 'Unavailable on web'
                  : 'Not requested yet'}
          </Text>

          <View style={[styles.settingRow, styles.lastRow]}>
            <View style={styles.settingTextCol}>
              <View style={styles.labelWithIcon}>
                <Smartphone size={14} color={OwnerTheme.colors.textSecondary} />
                <Text style={styles.settingLabel}>Enable Push Notifications</Text>
              </View>
              <Text style={styles.settingHint}>
                Receive operational alerts on this device through the PGwala app
              </Text>
            </View>
            <Switch
              value={prefs.pushEnabled}
              onValueChange={(val) => updatePrefs({ pushEnabled: val })}
              trackColor={HIGH_CONTRAST_SWITCH_COLORS}
              thumbColor={SWITCH_THUMB_COLOR}
            />
          </View>
        </View>

        {/* Quiet Hours Section */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Moon size={18} color={OwnerTheme.colors.primary} />
            <Text style={styles.cardTitle}>Quiet Hours</Text>
          </View>
          <Text style={styles.cardDescription}>
            Silence non-urgent notifications during overnight hours.
          </Text>

          <View style={styles.settingRow}>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>Enable Quiet Hours</Text>
              <Text style={styles.settingHint}>
                Hold non-critical alerts during your selected sleep window
              </Text>
            </View>
            <Switch
              value={prefs.quietHoursEnabled}
              onValueChange={(val) => updatePrefs({ quietHoursEnabled: val })}
              trackColor={HIGH_CONTRAST_SWITCH_COLORS}
              thumbColor={SWITCH_THUMB_COLOR}
            />
          </View>

          <View
            style={[
              styles.quietPresetsContainer,
              !prefs.quietHoursEnabled && styles.nestedDisabled,
            ]}
            pointerEvents={prefs.quietHoursEnabled ? 'auto' : 'none'}>
            <Text style={styles.presetsLabel}>Quiet Hours Window</Text>
            <View style={styles.presetsWrap}>
              {QUIET_HOURS_PRESETS.map((windowLabel) => {
                const isSelected = prefs.quietHoursWindow === windowLabel;
                return (
                  <Pressable
                    key={windowLabel}
                    accessibilityRole="radio"
                    accessibilityState={{
                      selected: isSelected,
                      disabled: !prefs.quietHoursEnabled,
                    }}
                    disabled={!prefs.quietHoursEnabled}
                    onPress={() =>
                      updatePrefs({ quietHoursWindow: windowLabel })
                    }
                    style={[
                      styles.presetChip,
                      isSelected && styles.presetChipActive,
                    ]}>
                    <Text
                      style={[
                        styles.presetChipText,
                        isSelected && styles.presetChipTextActive,
                      ]}>
                      {windowLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {/* Test Notification Action */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Send size={17} color={OwnerTheme.colors.primary} />
            <Text style={styles.cardTitle}>Verify Device Alerts</Text>
          </View>
          <Text style={styles.cardDescription}>
            Trigger an immediate sample notification to verify alerts are
            working on this device.
          </Text>

          <PrimaryButton
            label="Send Test Notification"
            icon={Bell}
            onPress={handleSendTestNotification}
            loading={testingNotif}
          />

          {testNotice && (
            <View style={styles.testNoticeBox}>
              <Text style={styles.testNoticeText}>{testNotice}</Text>
            </View>
          )}
        </View>

        <View style={{ height: 32 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: OwnerTheme.colors.background,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: OwnerTheme.radius.card,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    padding: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: OwnerTheme.colors.textPrimary,
  },
  cardDescription: {
    fontSize: 13,
    color: OwnerTheme.colors.textSecondary,
    marginBottom: 12,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: OwnerTheme.colors.borderLight,
    gap: 12,
  },
  lastRow: {
    borderBottomWidth: 0,
    paddingBottom: 4,
  },
  settingTextCol: {
    flex: 1,
  },
  labelWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  settingLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: OwnerTheme.colors.textPrimary,
  },
  settingHint: {
    fontSize: 12,
    color: OwnerTheme.colors.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  nestedChildren: {
    marginLeft: 14,
    paddingLeft: 14,
    marginTop: 4,
    borderLeftWidth: 2,
    borderLeftColor: OwnerTheme.colors.border,
  },
  nestedDisabled: {
    opacity: 0.45,
  },
  quietPresetsContainer: {
    marginTop: 12,
  },
  presetsLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
    marginBottom: 8,
  },
  presetsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: OwnerTheme.radius.full,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    backgroundColor: '#FAFAFA',
  },
  presetChipActive: {
    borderColor: OwnerTheme.colors.primary,
    backgroundColor: OwnerTheme.colors.primaryLight,
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
  },
  presetChipTextActive: {
    color: OwnerTheme.colors.primary,
    fontWeight: '700',
  },
  testNoticeBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: OwnerTheme.radius.sm,
    backgroundColor: OwnerTheme.colors.primarySoft,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.primaryLight,
  },
  testNoticeText: {
    fontSize: 12,
    color: OwnerTheme.colors.textPrimary,
    lineHeight: 17,
  },
  savedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: OwnerTheme.colors.successLight,
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: OwnerTheme.radius.md,
    padding: 10,
  },
  savedBannerText: {
    fontSize: 13,
    color: OwnerTheme.colors.success,
    fontWeight: '600',
  },
});
