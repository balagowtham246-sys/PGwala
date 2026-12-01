import { extractErrorMessage } from '@/lib/error-utils';
import { fail, ok, type ServiceResult } from '@/lib/service-result';
import { supabase } from '@/lib/supabase';

export const QUIET_HOURS_PRESETS = [
  '10:00 PM – 7:00 AM',
  '11:00 PM – 6:00 AM',
  '9:00 PM – 7:00 AM',
] as const;

export type QuietHoursWindow = (typeof QUIET_HOURS_PRESETS)[number];

export interface OwnerNotificationPreferences {
  pushEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursWindow: QuietHoursWindow;
}

export const DEFAULT_OWNER_NOTIFICATION_PREFERENCES: OwnerNotificationPreferences = {
  pushEnabled: true,
  quietHoursEnabled: false,
  quietHoursWindow: '10:00 PM – 7:00 AM',
};

function isValidQuietWindow(val: unknown): val is QuietHoursWindow {
  return (
    typeof val === 'string' &&
    (QUIET_HOURS_PRESETS as readonly string[]).includes(val)
  );
}

export async function fetchOwnerNotificationPreferences(
  ownerId: string
): Promise<ServiceResult<OwnerNotificationPreferences>> {
  try {
    const { data, error } = await supabase
      .from('owner_notification_preferences')
      .select('push_enabled, quiet_hours_enabled, quiet_hours_window')
      .eq('owner_id', ownerId)
      .maybeSingle();

    if (error) {
      return fail(extractErrorMessage(error, 'Failed to load notification preferences.'));
    }

    if (!data) {
      return ok({ ...DEFAULT_OWNER_NOTIFICATION_PREFERENCES });
    }

    return ok({
      pushEnabled:
        typeof data.push_enabled === 'boolean'
          ? data.push_enabled
          : DEFAULT_OWNER_NOTIFICATION_PREFERENCES.pushEnabled,
      quietHoursEnabled:
        typeof data.quiet_hours_enabled === 'boolean'
          ? data.quiet_hours_enabled
          : DEFAULT_OWNER_NOTIFICATION_PREFERENCES.quietHoursEnabled,
      quietHoursWindow: isValidQuietWindow(data.quiet_hours_window)
        ? data.quiet_hours_window
        : DEFAULT_OWNER_NOTIFICATION_PREFERENCES.quietHoursWindow,
    });
  } catch (err) {
    return fail(extractErrorMessage(err, 'Failed to load notification preferences.'));
  }
}

export async function saveOwnerNotificationPreferences(
  ownerId: string,
  prefs: OwnerNotificationPreferences
): Promise<ServiceResult<OwnerNotificationPreferences>> {
  try {
    const { error } = await supabase.from('owner_notification_preferences').upsert(
      {
        owner_id: ownerId,
        push_enabled: prefs.pushEnabled,
        quiet_hours_enabled: prefs.quietHoursEnabled,
        quiet_hours_window: prefs.quietHoursWindow,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'owner_id' }
    );

    if (error) {
      return fail(extractErrorMessage(error, 'Failed to save notification preferences.'));
    }

    return ok(prefs);
  } catch (err) {
    return fail(extractErrorMessage(err, 'Failed to save notification preferences.'));
  }
}
