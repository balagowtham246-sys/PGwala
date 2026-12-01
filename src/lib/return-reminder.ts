import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { resolveExpectedReturnDate } from '@/lib/ux-utils';

const RETURN_REMINDER_STORAGE_KEY = '@pgwala_return_reminder_id';

export async function cancelReturnReminderNotification(): Promise<void> {
  try {
    const existingId = await AsyncStorage.getItem(RETURN_REMINDER_STORAGE_KEY);
    if (existingId) {
      if (Platform.OS !== 'web') {
        await Notifications.cancelScheduledNotificationAsync(existingId).catch(() => {});
      }
      await AsyncStorage.removeItem(RETURN_REMINDER_STORAGE_KEY);
    }
  } catch {
    // Non-fatal
  }
}

export async function scheduleReturnReminderNotification(
  expectedReturnTime: string | null | undefined,
  departedAtIso: string,
  expectedReturnDate?: string | null
): Promise<void> {
  await cancelReturnReminderNotification();
  if (Platform.OS === 'web') return;
  const targetDate = resolveExpectedReturnDate(
    expectedReturnTime,
    departedAtIso,
    expectedReturnDate
  );
  if (!targetDate || targetDate.getTime() <= Date.now()) return;
  try {
    const existing = await Notifications.getPermissionsAsync();
    let granted = existing.granted || existing.status === 'granted';
    if (!granted && existing.canAskAgain !== false) {
      const req = await Notifications.requestPermissionsAsync();
      granted = req.granted || req.status === 'granted';
    }
    if (!granted) return;
    const notifId = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Return time reminder',
        body: 'Your expected return time has passed. Mark Inside or tell your PG owner if you are running late.',
        data: { type: 'return_reminder' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: targetDate,
      },
    });
    await AsyncStorage.setItem(RETURN_REMINDER_STORAGE_KEY, notifId);
  } catch {
    // Non-fatal: local notifications may be unavailable or denied
  }
}
