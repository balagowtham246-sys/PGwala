import Constants from 'expo-constants';
import { supabase } from './supabase';

export interface AppVersionConfig {
  id: string;
  platform: string;
  min_version: string;
  latest_version: string;
  apk_download_url: string | null;
  release_notes: string | null;
  is_mandatory: boolean;
}

export interface VersionCheckResult {
  isOutdated: boolean;
  isMandatory: boolean;
  currentVersion: string;
  minVersion: string;
  latestVersion: string;
  apkDownloadUrl: string | null;
  releaseNotes: string | null;
}

/**
 * Compare two semver strings (e.g. "1.0.0" vs "1.0.1").
 * Returns:
 *  -1 if v1 < v2
 *   0 if v1 == v2
 *   1 if v1 > v2
 */
export function compareSemver(v1: string, v2: string): number {
  const parts1 = (v1 || '0').split('.').map((p) => parseInt(p, 10) || 0);
  const parts2 = (v2 || '0').split('.').map((p) => parseInt(p, 10) || 0);

  const maxLength = Math.max(parts1.length, parts2.length);

  for (let i = 0; i < maxLength; i++) {
    const p1 = parts1[i] ?? 0;
    const p2 = parts2[i] ?? 0;

    if (p1 > p2) return 1;
    if (p1 < p2) return -1;
  }

  return 0;
}

/**
 * Retrieves the current installed app version from Expo constants.
 */
export function getAppVersion(): string {
  return Constants.expoConfig?.version || '1.0.0';
}

/**
 * Checks if the installed app version satisfies the minimum and latest requirements.
 * Gracefully defaults to passing if network or table is unavailable.
 */
export async function checkAppVersion(platform: 'android' | 'ios' = 'android'): Promise<VersionCheckResult> {
  const currentVersion = getAppVersion();

  try {
    const { data, error } = await supabase
      .from('app_versions')
      .select('id, platform, min_version, latest_version, apk_download_url, release_notes, is_mandatory')
      .eq('platform', platform)
      .maybeSingle();

    if (error || !data) {
      // If table doesn't exist yet or query fails, fail open to avoid locking out users
      return {
        isOutdated: false,
        isMandatory: false,
        currentVersion,
        minVersion: currentVersion,
        latestVersion: currentVersion,
        apkDownloadUrl: null,
        releaseNotes: null,
      };
    }

    const config = data as AppVersionConfig;
    const isBelowMin = compareSemver(currentVersion, config.min_version) < 0;
    const isBelowLatest = compareSemver(currentVersion, config.latest_version) < 0;

    return {
      isOutdated: isBelowMin || (isBelowLatest && config.is_mandatory),
      isMandatory: isBelowMin || config.is_mandatory,
      currentVersion,
      minVersion: config.min_version,
      latestVersion: config.latest_version,
      apkDownloadUrl: config.apk_download_url,
      releaseNotes: config.release_notes,
    };
  } catch {
    return {
      isOutdated: false,
      isMandatory: false,
      currentVersion,
      minVersion: currentVersion,
      latestVersion: currentVersion,
      apkDownloadUrl: null,
      releaseNotes: null,
    };
  }
}

export type UpdateGuardDisplayMode =
  | 'none'
  | 'mandatory_native'
  | 'optional_native'
  | 'ota_ready';

const TRUSTED_DOWNLOAD_HOST_SUFFIXES = [
  'expo.dev',
  'play.google.com',
  'apps.apple.com',
  'github.com',
  'objects.githubusercontent.com',
  'supabase.co',
  'pgwala.com',
  'pgwala.in',
] as const;

/**
 * Validates that an update download URL uses HTTPS and points to a trusted release/store host.
 */
export function isSafeDownloadUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return TRUSTED_DOWNLOAD_HOST_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
  } catch {
    return false;
  }
}

/**
 * Resolves which update prompt (if any) UpdateGuard should render,
 * prioritizing mandatory native binary upgrades ahead of OTA restarts.
 */
export function resolveUpdateGuardMode(params: {
  versionResult: VersionCheckResult | null;
  otaReady: boolean;
  dismissed: boolean;
}): UpdateGuardDisplayMode {
  const { versionResult, otaReady, dismissed } = params;
  if (versionResult?.isOutdated && versionResult.isMandatory) {
    return 'mandatory_native';
  }
  if (dismissed) {
    return 'none';
  }
  if (otaReady) {
    return 'ota_ready';
  }
  if (versionResult?.isOutdated) {
    return 'optional_native';
  }
  return 'none';
}

