import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

import {
  resetSecureAuthStorageForTests,
  SecureAuthStorage,
} from '../secure-auth-storage';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

const mockMmkvStore = new Map<string, string>();
const mockCreateMMKV = jest.fn((_opts?: unknown) => ({
  getString: (k: string) => mockMmkvStore.get(k),
  set: (k: string, v: string) => {
    mockMmkvStore.set(k, v);
  },
  remove: (k: string) => {
    mockMmkvStore.delete(k);
  },
}));

jest.mock('react-native-mmkv', () => ({
  createMMKV: (opts: unknown) => mockCreateMMKV(opts),
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { executionEnvironment: 'bare' },
  ExecutionEnvironment: { StoreClient: 'storeClient' },
}));

describe('SecureAuthStorage', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockMmkvStore.clear();
    await AsyncStorage.clear();
    resetSecureAuthStorageForTests();
  });

  it('encrypts auth session in MMKV with a SecureStore-backed key', async () => {
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValueOnce(null);
    (SecureStore.setItemAsync as jest.Mock).mockResolvedValueOnce(undefined);

    await SecureAuthStorage.setItem('sb-auth-token', '{"access_token":"abc"}');

    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      'pgwala_auth_mmkv_key_v1',
      expect.stringMatching(/^[0-9a-f]{64}$/)
    );
    expect(mockCreateMMKV).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'pgwala-auth-secure',
        encryptionKey: expect.stringMatching(/^[0-9a-f]{64}$/),
      })
    );
    expect(await SecureAuthStorage.getItem('sb-auth-token')).toBe('{"access_token":"abc"}');
    expect(await AsyncStorage.getItem('sb-auth-token')).toBeNull();
  });

  it('transparently migrates legacy plaintext AsyncStorage sessions into encrypted MMKV', async () => {
    const existingKey = 'a'.repeat(64);
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValueOnce(existingKey);
    await AsyncStorage.setItem('sb-legacy-session', '{"refresh_token":"xyz"}');

    const value = await SecureAuthStorage.getItem('sb-legacy-session');

    expect(value).toBe('{"refresh_token":"xyz"}');
    expect(mockMmkvStore.get('sb-legacy-session')).toBe('{"refresh_token":"xyz"}');
    expect(await AsyncStorage.getItem('sb-legacy-session')).toBeNull();
  });

  it('falls back gracefully to AsyncStorage when SecureStore is unavailable', async () => {
    (SecureStore.getItemAsync as jest.Mock).mockRejectedValueOnce(new Error('No keychain'));

    await SecureAuthStorage.setItem('sb-fallback', 'session-data');
    expect(await AsyncStorage.getItem('sb-fallback')).toBe('session-data');
    expect(await SecureAuthStorage.getItem('sb-fallback')).toBe('session-data');

    await SecureAuthStorage.removeItem('sb-fallback');
    expect(await SecureAuthStorage.getItem('sb-fallback')).toBeNull();
  });
});
