import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import {
  Bell,
  Building2,
  ChevronRight,
  Disc3,
  LogOut,
  ShieldCheck,
  UserCog,
  X,
} from 'lucide-react-native';

import { BiometricSettingsRow } from '@/components/biometric-settings-row';
import { SettingsComplianceSection } from '@/components/settings-compliance-section';
import { OwnerHeader } from '@/components/ui/owner';
import { OwnerWashingMachinesSheet } from '@/components/washing-machine/OwnerWashingMachinesSheet';
import { OwnerTheme } from '@/constants/theme';
import { useAuth } from '@/context/auth-context';
import { useProperty } from '@/context/property-context';
import { isDeveloperAccessAllowed } from '@/lib/dev-tasks';

export default function OwnerSettingsScreen() {
  const { user, profile, signOut } = useAuth();
  const { selectedProperty, properties } = useProperty();
  const colors = OwnerTheme.colors;

  const [ownerInfoVisible, setOwnerInfoVisible] = useState(false);
  const [wmModalVisible, setWmModalVisible] = useState(false);
  const [wmCount, setWmCount] = useState<number>(2);
  const [wmCountLoading, setWmCountLoading] = useState(false);

  const devTapCountRef = useRef(0);
  const devTapResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (devTapResetTimerRef.current) {
        clearTimeout(devTapResetTimerRef.current);
      }
    };
  }, []);

  const handleVersionFooterTap = useCallback(() => {
    if (!isDeveloperAccessAllowed(user?.email)) return;
    devTapCountRef.current += 1;
    if (devTapResetTimerRef.current) {
      clearTimeout(devTapResetTimerRef.current);
    }
    if (devTapCountRef.current >= 5) {
      devTapCountRef.current = 0;
      router.push('/dev-monitor');
      return;
    }
    devTapResetTimerRef.current = setTimeout(() => {
      devTapCountRef.current = 0;
    }, 3000);
  }, [user?.email]);

  const handleWmCountChanged = useCallback((count: number, loading: boolean) => {
    setWmCount(count);
    setWmCountLoading(loading);
  }, []);

  const handleLogout = async () => {
    if (Platform.OS === 'web') {
      const confirmed =
        typeof window !== 'undefined'
          ? window.confirm('Are you sure you want to log out of PGwala?')
          : true;
      if (confirmed) {
        await signOut();
        router.replace('/login');
      }
      return;
    }

    Alert.alert('Log Out', 'Are you sure you want to log out of PGwala?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: async () => {
          await signOut();
          router.replace('/login');
        },
      },
    ]);
  };

  const getInitials = (name?: string | null) => {
    if (!name) return 'OW';
    const parts = name.trim().split(' ');
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <OwnerHeader
        title="Settings"
        subtitle={selectedProperty?.name || 'Owner Portal'}
        showBack
      />

      <ScrollView
        contentContainerStyle={styles.scrollContainer}
        showsVerticalScrollIndicator={false}>
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.profileCard,
            pressed && styles.profileCardPressed,
          ]}
          onPress={() => setOwnerInfoVisible(true)}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarText}>
              {getInitials(profile?.full_name)}
            </Text>
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.profileName}>
              {profile?.full_name || 'PG Owner'}
            </Text>
            <Text style={styles.profileSubtitle} numberOfLines={1}>
              {profile?.phone_number || user?.email || 'Owner Account'}
            </Text>
          </View>
          <ChevronRight size={18} color="#94A3B8" />
        </Pressable>

        {/* Group 1: Properties & Operations */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>ACCOMMODATIONS</Text>
          <View style={styles.groupedCard}>
            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.settingsRow,
                styles.rowDivider,
                pressed && styles.rowPressed,
              ]}
              onPress={() => router.push('/owner-properties')}>
              <View
                style={[
                  styles.iconWrap,
                  { backgroundColor: OwnerTheme.colors.primaryLight },
                ]}>
                <Building2 size={18} color={OwnerTheme.colors.primary} />
              </View>
              <View style={styles.rowContent}>
                <Text style={styles.rowTitle}>PG Properties</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  {selectedProperty?.name || 'Manage PGs'} • {properties.length}{' '}
                  {properties.length === 1 ? 'property' : 'properties'}
                </Text>
              </View>
              <ChevronRight size={18} color={OwnerTheme.colors.textMuted} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.settingsRow,
                styles.rowDivider,
                pressed && styles.rowPressed,
              ]}
              onPress={() => router.push('/owner-wardens')}>
              <View
                style={[
                  styles.iconWrap,
                  { backgroundColor: OwnerTheme.colors.primaryLight },
                ]}>
                <UserCog size={18} color={OwnerTheme.colors.primary} />
              </View>
              <View style={styles.rowContent}>
                <Text style={styles.rowTitle}>Wardens</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  Assign food-alert wardens to your PGs
                </Text>
              </View>
              <ChevronRight size={18} color={OwnerTheme.colors.textMuted} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.settingsRow,
                pressed && styles.rowPressed,
              ]}
              onPress={() => setWmModalVisible(true)}>
              <View
                style={[
                  styles.iconWrap,
                  { backgroundColor: OwnerTheme.colors.primaryLight },
                ]}>
                <Disc3 size={18} color={OwnerTheme.colors.primary} />
              </View>
              <View style={styles.rowContent}>
                <Text style={styles.rowTitle}>Washing Machines</Text>
                <Text style={styles.rowSubtitle}>
                  {wmCountLoading
                    ? 'Checking units...'
                    : `${wmCount} unit${wmCount === 1 ? '' : 's'} · Live status, force-free & setup`}
                </Text>
              </View>
              <ChevronRight size={18} color={OwnerTheme.colors.textMuted} />
            </Pressable>
          </View>
        </View>

        {/* Group 2: Preferences & Security */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>PREFERENCES & SECURITY</Text>
          <View style={styles.groupedCard}>
            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.settingsRow,
                styles.rowDivider,
                pressed && styles.rowPressed,
              ]}
              onPress={() => router.push('/owner-notifications')}>
              <View
                style={[
                  styles.iconWrap,
                  { backgroundColor: OwnerTheme.colors.warningLight },
                ]}>
                <Bell size={18} color={OwnerTheme.colors.warning} />
              </View>
              <View style={styles.rowContent}>
                <Text style={styles.rowTitle}>Notifications & Alerts</Text>
                <Text style={styles.rowSubtitle}>
                  Push notifications & quiet hours
                </Text>
              </View>
              <ChevronRight size={18} color={OwnerTheme.colors.textMuted} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.settingsRow,
                pressed && styles.rowPressed,
              ]}
              onPress={() => router.push('/owner-profile-edit')}>
              <View style={[styles.iconWrap, { backgroundColor: '#F1F5F9' }]}>
                <ShieldCheck
                  size={18}
                  color={OwnerTheme.colors.textPrimary}
                />
              </View>
              <View style={styles.rowContent}>
                <Text style={styles.rowTitle}>Profile & Password</Text>
                <Text style={styles.rowSubtitle}>
                  Update contact details & change password
                </Text>
              </View>
              <ChevronRight size={18} color={OwnerTheme.colors.textMuted} />
            </Pressable>

            <BiometricSettingsRow />
          </View>
        </View>

        <SettingsComplianceSection role="owner" userEmail={user?.email} />

        {/* Group 3: Log Out */}
        <View style={styles.section}>
          <View style={styles.groupedCard}>
            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.settingsRow,
                pressed && styles.rowPressed,
              ]}
              onPress={handleLogout}>
              <View
                style={[
                  styles.iconWrap,
                  { backgroundColor: OwnerTheme.colors.dangerLight },
                ]}>
                <LogOut size={18} color={OwnerTheme.colors.danger} />
              </View>
              <View style={styles.rowContent}>
                <Text style={styles.logoutText}>Log Out of PGwala</Text>
              </View>
            </Pressable>
          </View>
        </View>

        <Pressable accessibilityRole="text" onPress={handleVersionFooterTap}>
          <Text style={[styles.versionText, { color: colors.textMuted }]}>
            PGwala v{Constants.expoConfig?.version || '1.0.0'} • Owner Portal
          </Text>
        </Pressable>
      </ScrollView>

      {/* Read-only Owner Information Modal */}
      <Modal
        visible={ownerInfoVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setOwnerInfoVisible(false)}>
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityLabel="Close owner information modal"
            onPress={() => setOwnerInfoVisible(false)}
          />
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                Owner Information
              </Text>
              <Pressable hitSlop={8} onPress={() => setOwnerInfoVisible(false)}>
                <X size={20} color={colors.textSecondary} />
              </Pressable>
            </View>
            <View style={styles.infoList}>
              <View>
                <Text style={styles.rowSubtitle}>Full Name</Text>
                <Text style={styles.rowTitle}>
                  {profile?.full_name || 'PG Owner'}
                </Text>
              </View>
              <View>
                <Text style={styles.rowSubtitle}>Email</Text>
                <Text style={styles.rowTitle}>{user?.email || '—'}</Text>
              </View>
              <View>
                <Text style={styles.rowSubtitle}>Phone</Text>
                <Text style={styles.rowTitle}>
                  {profile?.phone_number || 'Not added'}
                </Text>
              </View>
              <View>
                <Text style={styles.rowSubtitle}>Properties Managed</Text>
                <Text style={styles.rowTitle}>{properties.length}</Text>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      <OwnerWashingMachinesSheet
        visible={wmModalVisible}
        propertyId={selectedProperty?.id ?? null}
        propertyName={selectedProperty?.name}
        onClose={() => setWmModalVisible(false)}
        onCountChanged={handleWmCountChanged}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: OwnerTheme.colors.background,
  },
  scrollContainer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 40,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
    justifyContent: 'flex-start',
    gap: 12,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#0F172A',
    padding: 14,
    gap: 12,
  },
  profileCardPressed: {
    opacity: 0.9,
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: OwnerTheme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  profileSubtitle: {
    fontSize: 13,
    color: '#94A3B8',
    marginTop: 2,
  },
  section: {
    gap: 4,
  },
  sectionHeader: {
    fontSize: 11,
    fontWeight: '700',
    color: OwnerTheme.colors.textMuted,
    letterSpacing: 0.6,
    marginLeft: 4,
  },
  groupedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: OwnerTheme.radius.card,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    overflow: 'hidden',
  },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: OwnerTheme.colors.borderLight,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: OwnerTheme.radius.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rowContent: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: OwnerTheme.colors.textPrimary,
  },
  rowSubtitle: {
    fontSize: 12,
    color: OwnerTheme.colors.textSecondary,
    marginTop: 2,
  },
  logoutText: {
    fontSize: 14,
    fontWeight: '700',
    color: OwnerTheme.colors.danger,
  },
  rowPressed: {
    backgroundColor: '#F8FAFC',
  },
  versionText: {
    textAlign: 'center',
    fontSize: 12,
    color: OwnerTheme.colors.textMuted,
    marginTop: 6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#FFFFFF',
    borderRadius: OwnerTheme.radius.card,
    padding: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: OwnerTheme.colors.textPrimary,
  },
  infoList: {
    gap: 10,
    marginTop: 12,
  },
});
