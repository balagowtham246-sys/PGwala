import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { Href, router, useLocalSearchParams } from 'expo-router';
import { KeyRound, Trash2 } from 'lucide-react-native';

import { ResidentHeroCard } from '@/components/residents/ResidentHeroCard';
import {
  ResidentCheckoutModal,
  ResidentRecordPaymentModal,
  ResidentRoomChangeModal,
} from '@/components/residents/ResidentProfileModals';
import { ResidentProfileSections } from '@/components/residents/ResidentProfileSections';
import {
  generateResidentTempPassword,
  ResidentResetPasswordModal,
} from '@/components/residents/ResidentResetPasswordModal';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  OwnerHeader,
  StatusBadgeVariant,
} from '@/components/ui/owner';
import { OwnerTheme } from '@/constants/theme';
import { useToast } from '@/context/toast-context';
import { useConfirmMonthlyPaymentMutation } from '@/hooks/use-owner-billing';
import {
  useCheckoutResidentMutation,
  useResidentProfileQuery,
  useUpdateResidentWithLockMutation,
} from '@/hooks/use-residents';
import {
  buildWhatsAppReminderUrl,
  formatPaiseToRupees,
} from '@/lib/billing-utils';
import { invokeEdgeFunction } from '@/lib/edge-functions';
import { extractErrorMessage } from '@/lib/error-utils';
import { triggerSuccessHaptic } from '@/lib/haptics';
import { queryKeys } from '@/lib/query-keys';
import { supabase } from '@/lib/supabase';
import {
  calculateProRataFinalBillPaise,
  formatLocalIsoDate,
  maskIndianPhone,
  toSentenceCaseStatus,
  validateIndianPhone,
} from '@/lib/ux-utils';
import { PaymentMethod } from '@/services/billing.service';
import { subscribePropertyResidentsRealtime } from '@/services/residents.service';

export default function ResidentProfileScreen() {
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const residentId =
    typeof id === 'string' ? id : Array.isArray(id) ? id[0] : '';
  const { showToast } = useToast();

  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [showFullPhone, setShowFullPhone] = useState(false);

  // Inline Owner Notes editor
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');

  // Change Room modal state
  const [roomModalVisible, setRoomModalVisible] = useState(false);
  const [draftRoomNumber, setDraftRoomNumber] = useState('');
  const [draftBedLabel, setDraftBedLabel] = useState('');
  const [roomPickerRefreshSignal, setRoomPickerRefreshSignal] = useState(0);

  // Record Payment & Reset Password modal state
  const [paymentModalVisible, setPaymentModalVisible] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [resetPwdModalVisible, setResetPwdModalVisible] = useState(false);
  const [resetPwdDraft, setResetPwdDraft] = useState('');
  const [resettingPwd, setResettingPwd] = useState(false);
  const [resetPwdResult, setResetPwdResult] = useState<{
    email: string;
    password: string;
  } | null>(null);

  // Checkout modal & single-modal state machine (prevents nested Modal issues on iOS)
  const [checkoutModalMode, setCheckoutModalMode] = useState<
    'closed' | 'confirm' | 'date_picker'
  >('closed');
  const [leavingDateIso, setLeavingDateIso] = useState<string>(() =>
    formatLocalIsoDate()
  );
  const [generateFinalBill, setGenerateFinalBill] = useState(true);
  const checkingOutRef = useRef(false);

  const profileQuery = useResidentProfileQuery(residentId || undefined);
  const updateResidentMutation = useUpdateResidentWithLockMutation();
  const confirmPaymentMutation = useConfirmMonthlyPaymentMutation();
  const checkoutMutation = useCheckoutResidentMutation();

  const profile = residentId ? (profileQuery.data ?? null) : null;

  const handleOpenResetPassword = useCallback(() => {
    setResetPwdDraft(generateResidentTempPassword());
    setResetPwdResult(null);
    setResetPwdModalVisible(true);
  }, []);

  const handleConfirmResetPassword = useCallback(async () => {
    if (!profile || resettingPwd) return;
    const cleanPass = resetPwdDraft.trim();
    if (cleanPass.length < 6) {
      Alert.alert('Weak Password', 'Password must be at least 6 characters.');
      return;
    }
    setResettingPwd(true);
    try {
      const res = await invokeEdgeFunction<{
        success?: boolean;
        error?: string;
        target_email?: string;
      }>('reset-user-password', {
        target_type: 'resident',
        resident_id: profile.id,
        new_password: cleanPass,
      });
      if (!res?.success) {
        throw new Error(res?.error || 'Could not reset password.');
      }
      setResetPwdResult({
        email: res.target_email || '',
        password: cleanPass,
      });
      triggerSuccessHaptic();
      showToast(`Password reset for ${profile.fullName}`);
    } catch (err: unknown) {
      Alert.alert(
        'Reset Failed',
        extractErrorMessage(err, 'Could not reset resident password.')
      );
    } finally {
      setResettingPwd(false);
    }
  }, [profile, resettingPwd, resetPwdDraft, showToast]);

  const loading = Boolean(residentId) && profileQuery.isPending && !profile;
  const refreshing = manualRefreshing;
  const errorMessage = !residentId
    ? 'No resident ID provided.'
    : profileQuery.isError
      ? profileQuery.error.message
      : null;

  const savingNotes = updateResidentMutation.isPending && editingNotes;
  const savingRoom = updateResidentMutation.isPending && roomModalVisible;
  const confirmingPayment = confirmPaymentMutation.isPending;
  const checkingOut = checkoutMutation.isPending;

  const propertyId = profile?.propertyId ?? null;

  useEffect(() => {
    if (!propertyId || !residentId) return;
    return subscribePropertyResidentsRealtime(propertyId, () => {
      void qc.invalidateQueries({
        queryKey: queryKeys.residents.detail(residentId),
      });
    });
  }, [propertyId, residentId, qc]);

  const refetchProfile = profileQuery.refetch;
  const mutateUpdateResident = updateResidentMutation.mutateAsync;
  const isUpdatingResident = updateResidentMutation.isPending;
  const mutateConfirmPayment = confirmPaymentMutation.mutateAsync;
  const isConfirmingPayment = confirmPaymentMutation.isPending;

  const handleRefresh = useCallback(() => {
    if (!residentId) return;
    setManualRefreshing(true);
    void refetchProfile().finally(() => {
      setManualRefreshing(false);
    });
  }, [residentId, refetchProfile]);

  const phoneNumber = profile?.phoneNumber;

  const phoneValidation = useMemo(
    () => validateIndianPhone(phoneNumber),
    [phoneNumber]
  );
  const maskedPhone = useMemo(() => maskIndianPhone(phoneNumber), [phoneNumber]);
  const fullFormattedPhone = useMemo(() => {
    if (!phoneNumber) return 'Not set';
    return phoneValidation.valid
      ? phoneValidation.formatted
      : phoneNumber.trim() || 'Not set';
  }, [phoneNumber, phoneValidation]);

  const firstUnpaidCharge = useMemo(() => {
    if (!profile) return null;
    return (
      profile.recentCharges.find(
        (c) => c.status !== 'settled' && c.status !== 'paid'
      ) ?? null
    );
  }, [profile]);

  const proRataFinalBillPaise = useMemo(() => {
    if (!profile) return 0;
    return calculateProRataFinalBillPaise(
      profile.monthlyRentPaise,
      leavingDateIso
    );
  }, [profile, leavingDateIso]);

  const handleCallResident = useCallback(() => {
    if (!profile) return;
    const digits = phoneValidation.normalized10;
    if (!digits || digits.length < 10) {
      Alert.alert(
        'Phone Not Available',
        'No valid 10-digit phone number is saved for this resident.'
      );
      return;
    }
    Linking.openURL(`tel:${digits}`).catch(() => {
      Alert.alert(
        'Unable to Call',
        'Could not open the phone dialer on this device.'
      );
    });
  }, [profile, phoneValidation.normalized10]);

  const handleWhatsAppResident = useCallback(() => {
    if (!profile) return;
    const message =
      profile.pendingDuesPaise > 0
        ? `Hi ${profile.fullName}, friendly reminder regarding your pending PG dues of ${formatPaiseToRupees(profile.pendingDuesPaise)} at ${profile.propertyName}.`
        : `Hi ${profile.fullName}, reaching out from ${profile.propertyName} regarding your stay (Room ${profile.roomNumber}).`;
    const url = buildWhatsAppReminderUrl(profile.phoneNumber, message);
    if (!url) {
      Alert.alert(
        'Phone Not Available',
        'No valid 10-digit mobile number is saved for WhatsApp.'
      );
      return;
    }
    Linking.openURL(url).catch(() => {
      Alert.alert(
        'WhatsApp Unavailable',
        'Could not open WhatsApp on this device.'
      );
    });
  }, [profile]);

  const handleStartEditNotes = useCallback(() => {
    if (!profile) return;
    setNotesDraft(profile.notes ?? '');
    setEditingNotes(true);
  }, [profile]);

  const handleSaveNotes = useCallback(async () => {
    if (!profile || isUpdatingResident) return;
    const trimmed = notesDraft.trim();
    try {
      const outcome = await mutateUpdateResident({
        residentId: profile.id,
        propertyId: profile.propertyId,
        loadedUpdatedAt: profile.updatedAt,
        patch: { notes: trimmed || null },
      });

      if (outcome.status === 'stale') {
        Alert.alert('Update Conflict', outcome.message, [
          {
            text: 'Reload Latest',
            onPress: () => {
              setEditingNotes(false);
              void refetchProfile();
            },
          },
        ]);
        return;
      }

      if (outcome.status !== 'saved') {
        Alert.alert('Could Not Save Notes', outcome.message);
        return;
      }

      triggerSuccessHaptic();
      setEditingNotes(false);
    } catch (err) {
      Alert.alert(
        'Could Not Save Notes',
        err instanceof Error ? err.message : 'Failed to save notes.'
      );
    }
  }, [
    profile,
    notesDraft,
    isUpdatingResident,
    mutateUpdateResident,
    refetchProfile,
  ]);

  const handleOpenRoomModal = useCallback(() => {
    if (!profile) return;
    setDraftRoomNumber(profile.roomNumber);
    setDraftBedLabel(profile.bedLabel ?? '');
    setRoomPickerRefreshSignal((n) => n + 1);
    setRoomModalVisible(true);
  }, [profile]);

  const handleSaveRoomChange = useCallback(async () => {
    if (!profile || isUpdatingResident) return;
    if (!draftRoomNumber.trim() || !draftBedLabel.trim()) {
      Alert.alert(
        'Select Room & Bed',
        'Please choose a room and an available bed.'
      );
      return;
    }

    try {
      const outcome = await mutateUpdateResident({
        residentId: profile.id,
        propertyId: profile.propertyId,
        loadedUpdatedAt: profile.updatedAt,
        patch: {
          room_number: draftRoomNumber.trim(),
          bed_label: draftBedLabel.trim(),
          gender: profile.gender ?? undefined,
        },
      });

      if (
        outcome.status === 'bed_taken' ||
        outcome.status === 'stale' ||
        outcome.status === 'gender_mismatch'
      ) {
        Alert.alert('Unable to Move Resident', outcome.message);
        setRoomPickerRefreshSignal((n) => n + 1);
        void refetchProfile();
        return;
      }

      triggerSuccessHaptic();
      setRoomModalVisible(false);
    } catch (err) {
      Alert.alert(
        'Room Update Failed',
        err instanceof Error ? err.message : 'Could not update room.'
      );
    }
  }, [
    profile,
    draftRoomNumber,
    draftBedLabel,
    isUpdatingResident,
    mutateUpdateResident,
    refetchProfile,
  ]);

  const handleRecordPaymentPress = useCallback(() => {
    if (!profile) return;
    if (!firstUnpaidCharge) {
      router.push({
        pathname: '/billing-management',
        params: { residentId: profile.id },
      } as Href);
      return;
    }
    setPaymentMethod('cash');
    setPaymentModalVisible(true);
  }, [profile, firstUnpaidCharge]);

  const handleConfirmPayment = useCallback(async () => {
    if (!profile || !firstUnpaidCharge || isConfirmingPayment) return;
    try {
      const data = await mutateConfirmPayment({
        chargeId: firstUnpaidCharge.id,
        method: paymentMethod,
      });

      triggerSuccessHaptic();
      setPaymentModalVisible(false);
      showToast(
        `Marked ${formatPaiseToRupees(firstUnpaidCharge.amount_paise)} paid via ${paymentMethod.toUpperCase()} (Receipt #${data.receipt_number}).`
      );
    } catch (err) {
      Alert.alert(
        'Payment Confirmation Failed',
        err instanceof Error ? err.message : 'Could not confirm payment.'
      );
    }
  }, [
    profile,
    firstUnpaidCharge,
    paymentMethod,
    isConfirmingPayment,
    mutateConfirmPayment,
    showToast,
  ]);

  const handleOpenCheckoutModal = useCallback(() => {
    if (!profile) return;
    setLeavingDateIso(formatLocalIsoDate());
    setGenerateFinalBill(profile.monthlyRentPaise > 0);
    setCheckoutModalMode('confirm');
  }, [profile]);

  const handleConfirmCheckout = useCallback(async () => {
    if (!profile || checkoutMutation.isPending || checkingOutRef.current)
      return;
    checkingOutRef.current = true;
    try {
      const outcome = await checkoutMutation.mutateAsync({
        residentId: profile.id,
        propertyId: profile.propertyId,
        leavingDateIso,
        generateFinalBill,
        finalBillPaise: generateFinalBill ? proRataFinalBillPaise : 0,
      });

      triggerSuccessHaptic();
      setCheckoutModalMode('closed');

      const wmSuffix =
        outcome.releasedMachinesCount > 0 ? ' · Active wash released' : '';
      const summaryNote = outcome.finalBillCreated
        ? `${profile.fullName} checked out · Final bill ${formatPaiseToRupees(proRataFinalBillPaise)} added${wmSuffix}.`
        : `${profile.fullName} checked out · ${profile.bedLabel || 'Bed'} in Room ${profile.roomNumber} is free${wmSuffix}.`;

      showToast(summaryNote);
      if (router.canGoBack()) {
        router.back();
      }
    } catch (err) {
      Alert.alert(
        'Check-out Failed',
        err instanceof Error ? err.message : 'Could not check out resident.'
      );
    } finally {
      checkingOutRef.current = false;
    }
  }, [
    profile,
    checkoutMutation,
    leavingDateIso,
    generateFinalBill,
    proRataFinalBillPaise,
    showToast,
  ]);

  const handleDeletePermanently = useCallback(() => {
    if (!profile) return;
    Alert.alert(
      'Delete Resident Permanently?',
      `This will permanently delete ${profile.fullName} (Room ${profile.roomNumber}) and cannot be undone. Use Check Out if you want to preserve stay history.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Permanently',
          style: 'destructive',
          onPress: async () => {
            try {
              const { error } = await supabase
                .from('residents')
                .delete()
                .eq('id', profile.id);
              if (error) throw error;
              void qc.invalidateQueries({ queryKey: queryKeys.residents.all });
              void qc.invalidateQueries({ queryKey: queryKeys.dashboard.all });
              showToast(`Deleted ${profile.fullName}`);
              if (router.canGoBack()) router.back();
              else router.replace('/residents-directory');
            } catch (err: unknown) {
              Alert.alert(
                'Delete Failed',
                err instanceof Error ? err.message : 'Could not delete resident.'
              );
            }
          },
        },
      ]
    );
  }, [profile, qc, showToast]);

  if (loading && !profile) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <OwnerHeader title="Resident Profile" showBack />
        <LoadingState message="Loading resident profile..." />
      </SafeAreaView>
    );
  }

  if (!profile) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <OwnerHeader title="Resident Profile" showBack />
        <View style={styles.statePad}>
          {errorMessage ? (
            <ErrorState
              message={errorMessage}
              onRetry={() => void profileQuery.refetch()}
            />
          ) : (
            <EmptyState
              title="Resident not found"
              description="This resident profile could not be loaded."
              actionLabel="Go back"
              onAction={() => router.back()}
            />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const roomBedDisplay = profile.bedLabel
    ? `Room ${profile.roomNumber} · ${profile.bedLabel}`
    : `Room ${profile.roomNumber}`;
  const gateStatusLabel = toSentenceCaseStatus(profile.gateStatus);
  const gateStatusVariant: StatusBadgeVariant =
    profile.gateStatus === 'IN' ? 'success' : 'warning';
  const hasPhone = Boolean(profile.phoneNumber && profile.phoneNumber.trim());

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <OwnerHeader
        title="Resident Profile"
        subtitle={profile.propertyName}
        showBack
      />

      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[OwnerTheme.colors.primary]}
            />
          }>
          {errorMessage ? (
            <ErrorState
              message={errorMessage}
              onRetry={() => void profileQuery.refetch()}
              style={styles.errorMargin}
            />
          ) : null}

          <ResidentHeroCard
            fullName={profile.fullName}
            roomBedDisplay={roomBedDisplay}
            gateStatusLabel={gateStatusLabel}
            gateStatusVariant={gateStatusVariant}
            isActive={profile.isActive}
            monthlyRentPaise={profile.monthlyRentPaise}
            pendingDuesPaise={profile.pendingDuesPaise}
            hasPhone={hasPhone}
            showFullPhone={showFullPhone}
            fullFormattedPhone={fullFormattedPhone}
            maskedPhone={maskedPhone}
            onTogglePhone={() => setShowFullPhone((prev) => !prev)}
            onCall={handleCallResident}
            onWhatsApp={handleWhatsAppResident}
          />

          <ResidentProfileSections
            profile={profile}
            roomBedDisplay={roomBedDisplay}
            gateStatusLabel={gateStatusLabel}
            gateStatusVariant={gateStatusVariant}
            editingNotes={editingNotes}
            notesDraft={notesDraft}
            savingNotes={savingNotes}
            onChangeNotesDraft={setNotesDraft}
            onStartEditNotes={handleStartEditNotes}
            onCancelEditNotes={() => setEditingNotes(false)}
            onSaveNotes={handleSaveNotes}
            onOpenRoomModal={handleOpenRoomModal}
            onRecordPaymentPress={handleRecordPaymentPress}
            onOpenCheckoutModal={handleOpenCheckoutModal}
          />

          {profile.profileId ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Reset app password for ${profile.fullName}`}
              style={({ pressed }) => [
                styles.resetPwdBtn,
                pressed && styles.pressedFade,
              ]}
              onPress={handleOpenResetPassword}>
              <KeyRound size={15} color={OwnerTheme.colors.primary} />
              <Text style={styles.resetPwdBtnText}>Reset App Password</Text>
            </Pressable>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete ${profile.fullName} permanently`}
            style={({ pressed }) => [
              styles.deleteResidentBtn,
              pressed && styles.pressedFade,
            ]}
            onPress={handleDeletePermanently}>
            <Trash2 size={15} color="#DC2626" />
            <Text style={styles.deleteResidentBtnText}>
              Delete Resident Permanently
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>

      <ResidentRoomChangeModal
        visible={roomModalVisible}
        savingRoom={savingRoom}
        roomBedDisplay={roomBedDisplay}
        profile={profile}
        draftRoomNumber={draftRoomNumber}
        draftBedLabel={draftBedLabel}
        roomPickerRefreshSignal={roomPickerRefreshSignal}
        onSelectRoomBed={(room, bed) => {
          setDraftRoomNumber(room);
          setDraftBedLabel(bed);
        }}
        onSave={handleSaveRoomChange}
        onClose={() => setRoomModalVisible(false)}
      />

      <ResidentRecordPaymentModal
        visible={paymentModalVisible}
        confirmingPayment={confirmingPayment}
        firstUnpaidCharge={firstUnpaidCharge}
        paymentMethod={paymentMethod}
        onSelectMethod={setPaymentMethod}
        onConfirm={handleConfirmPayment}
        onClose={() => setPaymentModalVisible(false)}
      />

      <ResidentCheckoutModal
        checkoutModalMode={checkoutModalMode}
        checkingOut={checkingOut}
        profile={profile}
        leavingDateIso={leavingDateIso}
        generateFinalBill={generateFinalBill}
        proRataFinalBillPaise={proRataFinalBillPaise}
        onOpenDatePicker={() => setCheckoutModalMode('date_picker')}
        onSelectLeavingDate={(iso) => setLeavingDateIso(iso)}
        onToggleGenerateFinalBill={setGenerateFinalBill}
        onConfirmCheckout={handleConfirmCheckout}
        onBackToConfirm={() => setCheckoutModalMode('confirm')}
        onClose={() => setCheckoutModalMode('closed')}
      />

      <ResidentResetPasswordModal
        visible={resetPwdModalVisible}
        fullName={profile.fullName}
        roomNumber={profile.roomNumber}
        phoneNumber={profile.phoneNumber}
        hasPhone={hasPhone}
        draftPassword={resetPwdDraft}
        resetting={resettingPwd}
        result={resetPwdResult}
        onChangeDraft={setResetPwdDraft}
        onRegenerate={() => setResetPwdDraft(generateResidentTempPassword())}
        onConfirm={() => void handleConfirmResetPassword()}
        onClose={() => setResetPwdModalVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: OwnerTheme.colors.background,
  },
  flexOne: {
    flex: 1,
  },
  statePad: {
    flex: 1,
    padding: OwnerTheme.spacing.lg,
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: OwnerTheme.spacing.lg,
    paddingTop: OwnerTheme.spacing.md,
    paddingBottom: OwnerTheme.spacing.xxxl,
    gap: 12,
  },
  errorMargin: {
    marginBottom: 12,
  },
  resetPwdBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  resetPwdBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: OwnerTheme.colors.primary,
  },
  deleteResidentBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  deleteResidentBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#DC2626',
  },
  pressedFade: {
    opacity: 0.78,
  },
});
