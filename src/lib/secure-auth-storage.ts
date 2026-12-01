import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform, TurboModuleRegistry } from 'react-native';
import type { MMKV } from 'react-native-mmkv';

const SECURE_MMKV_ID = 'pgwala-auth-secure';
const SECURE_KEY_NAME = 'pgwala_auth_mmkv_key_v1';

let encryptedMmkvPromise: Promise<MMKV | null> | null = null;

function generateRandomHexKey(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function getOrCreateEncryptionKey(): Promise<string | null> {
  try {
    const existing = await SecureStore.getItemAsync(SECURE_KEY_NAME);
    if (existing && existing.length >= 32) {
      return existing;
    }
    const freshKey = generateRandomHexKey(32);
    await SecureStore.setItemAsync(SECURE_KEY_NAME, freshKey);
    return freshKey;
  } catch {
    return null;
  }
}

async function initEncryptedMmkv(): Promise<MMKV | null> {
  if (
    Platform.OS === 'web' ||
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
    (process.env.NODE_ENV !== 'test' && !TurboModuleRegistry.get('NitroModules'))
  ) {
    return null;
  }

  const encryptionKey = await getOrCreateEncryptionKey();
  if (!encryptionKey) {
    return null;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createMMKV } = require('react-native-mmkv') as typeof import('react-native-mmkv');
    return createMMKV({ id: SECURE_MMKV_ID, encryptionKey });
  } catch {
    return null;
  }
}

async function getEncryptedMmkv(): Promise<MMKV | null> {
  if (!encryptedMmkvPromise) {
    encryptedMmkvPromise = initEncryptedMmkv();
  }
  return encryptedMmkvPromise;
}

/**
 * Resets cached encrypted MMKV handle (for unit tests only).
 */
export function resetSecureAuthStorageForTests(): void {
  encryptedMmkvPromise = null;
}

/**
 * Hardware-backed encrypted auth session storage for Supabase:
 * - Native dev/prod builds: Encrypted MMKV keyed by a 256-bit random key in expo-secure-store
 *   (avoids Android's 2 KB SecureStore item limit while encrypting JWTs at rest).
 * - Transparent one-time migration from legacy plaintext AsyncStorage sessions.
 * - Safe fallback to localStorage (Web) or AsyncStorage (Expo Go / unsupported runtimes).
 */
export const SecureAuthStorage = {
  getItem: async (key: string): Promise<string | null> => {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      return window.localStorage.getItem(key);
    }

    const mmkv = await getEncryptedMmkv();
    if (mmkv) {
      const encryptedValue = mmkv.getString(key);
      if (encryptedValue !== undefined) {
        return encryptedValue;
      }

      // One-time transparent migration from legacy plaintext AsyncStorage
      const legacyValue = await AsyncStorage.getItem(key);
      if (legacyValue !== null) {
        try {
          mmkv.set(key, legacyValue);
          await AsyncStorage.removeItem(key);
        } catch {
          // Non-fatal: still return the session value
        }
        return legacyValue;
      }
      return null;
    }

    return AsyncStorage.getItem(key);
  },

  setItem: async (key: string, value: string): Promise<void> => {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(key, value);
      return;
    }

    const mmkv = await getEncryptedMmkv();
    if (mmkv) {
      mmkv.set(key, value);
      await AsyncStorage.removeItem(key).catch(() => {});
      return;
    }

    await AsyncStorage.setItem(key, value);
  },

  removeItem: async (key: string): Promise<void> => {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.removeItem(key);
      return;
    }

    const mmkv = await getEncryptedMmkv();
    if (mmkv) {
      mmkv.remove(key);
    }
    await AsyncStorage.removeItem(key).catch(() => {});
  },
};
