import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Href,
  router,
  useFocusEffect,
  useLocalSearchParams,
} from 'expo-router';
import { CheckCircle2 } from 'lucide-react-native';

import { OwnerTheme } from '@/constants/theme';
import { useAuth } from '@/context/auth-context';
import { useProperty } from '@/context/property-context';
import { useToast } from '@/context/toast-context';
import {
  useLinkedResidentProfileQuery,
  useLinkStudentAccountMutation,
  useResidentUpdatedAtFallbackQuery,
  useUnlinkStudentAccountMutation,
} from '@/hooks/use-edit-resident-queries';
import {
  useActiveResidentPeersQuery,
  useCheckoutResidentMutation,
  useResidentProfileQuery,
  useUpdateResidentWithLockMutation,
} from '@/hooks/use-residents';
import { extractErrorMessage } from '@/lib/error-utils';
import {
  formatLocalIsoDate,
  getIstCalendarParts,
  inferPropertyGender,
  isValidIsoDate,
  normalizeIndianPhoneDigits,
  PropertyGenderType,
  ResidentGender,
  validateIndianPhone,
} from '@/lib/ux-utils';
import { ResidentUpdatePatch } from '@/services/residents.service';
import { EditResidentInfoSection } from '@/components/residents/EditResidentInfoSection';
import {
  isValidResidentEmail,
  paiseToRupeesInput,
  parseRupeesToPaiseOrZero,
} from '@/components/residents/resident-form-utils';
import {
  EditResidentDangerZone,
  EditResidentPortalSection,
} from '@/components/residents/ResidentFormSections';
import { ResidentValidationBanner } from '@/components/residents/ResidentValidationBanner';
import { CalendarDatePickerModal } from '@/components/ui/calendar-date-picker-modal';
import { ErrorState, OwnerHeader } from '@/components/ui/owner';

interface ResidentData {
  id: string;
  property_id: string;
  propertyName: string;
  propertyGender: PropertyGenderType;
  profile_id: string | null;
  full_name: string;
  phone_number: string | null;
  room_number: string;
  bed_label: string | null;
  gender: ResidentGender | null;
  joining_date: string | null;
  monthly_rent_paise: number;
  deposit_paise: number;
  emergency_contact: string | null;
  notes: string | null;
  is_active: boolean;
  profile?: {
    id: string;
    full_name: string;
  } | null;
}

interface LoadedFormValues {
  fullName: string;
  gender: ResidentGender;
  roomNumber: string;
  bedLabel: string;
  phoneNumber: string;
  joiningDate: string;
  monthlyRent: string;
  depositAmount: string;
  emergencyContact: string;
  notes: string;
}

export default function EditResidentScreen() {
  const { user } = useAuth();
  const { properties, selectedPropertyId } = useProperty();
  const { showToast } = useToast();
  const { id } = useLocalSearchParams<{ id?: string }>();

  const [formDraft, setFormDraft] = useState<{
    residentId: string;
    edits: Partial<LoadedFormValues>;
  }>({ residentId: '', edits: {} });
  const [savedUpdatedAtOverride, setSavedUpdatedAtOverride] = useState<{
    residentId: string;
    updatedAt: string | null;
  } | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [studentEmail, setStudentEmail] = useState('');
  const [roomRefreshSignal, setRoomRefreshSignal] = useState(0);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoadError, setIsLoadError] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const clearError = useCallback(() => {
    setIsLoadError(false);
    setErrorMessage(null);
  }, []);

  const showFormError = useCallback((msg: string) => {
    setIsLoadError(false);
    setErrorMessage(msg);
  }, []);

  const profileQuery = useResidentProfileQuery(user?.id ? id : undefined);
  const linkedProfileQuery = useLinkedResidentProfileQuery(
    profileQuery.data?.profileId
  );
  const updatedAtFallbackQuery = useResidentUpdatedAtFallbackQuery(
    profileQuery.data?.id,
    Boolean(profileQuery.data?.updatedAt)
  );
  const peersQuery = useActiveResidentPeersQuery(profileQuery.data?.propertyId);

  const updateResidentMutation = useUpdateResidentWithLockMutation();
  const checkoutMutation = useCheckoutResidentMutation();
  const clearUpdatedAtOverride = useCallback(
    () => setSavedUpdatedAtOverride(null),
    []
  );
  const linkStudentMutation = useLinkStudentAccountMutation(
    clearUpdatedAtOverride
  );
  const unlinkStudentMutation = useUnlinkStudentAccountMutation(
    clearUpdatedAtOverride
  );

  const saving = updateResidentMutation.isPending;
  const deactivating = checkoutMutation.isPending;
  const linking = linkStudentMutation.isPending;
  const unlinking = unlinkStudentMutation.isPending;
  const loading = Boolean(id) && (!user?.id || profileQuery.isLoading);

  const resident: ResidentData | null = useMemo(() => {
    const data = profileQuery.data;
    if (!data) return null;
    const ctxProp = properties.find((p) => p.id === data.propertyId);
    const resolvedPropGender =
      ctxProp?.gender_type ??
      inferPropertyGender(data.propertyName, data.propertyGender);

    return {
      id: data.id,
      property_id: data.propertyId,
      propertyName: data.propertyName,
      propertyGender: resolvedPropGender,
      profile_id: data.profileId,
      full_name: data.fullName,
      phone_number: data.phoneNumber,
      room_number: data.roomNumber,
      bed_label: data.bedLabel,
      gender: data.gender,
      joining_date: data.joiningDate,
      monthly_rent_paise: data.monthlyRentPaise,
      deposit_paise: data.depositPaise,
      emergency_contact: data.emergencyContact,
      notes: data.notes,
      is_active: data.isActive,
      profile: data.profileId ? (linkedProfileQuery.data ?? null) : null,
    };
  }, [profileQuery.data, properties, linkedProfileQuery.data]);

  const loadedUpdatedAt = useMemo(() => {
    if (!profileQuery.data) return null;
    if (
      savedUpdatedAtOverride &&
      savedUpdatedAtOverride.residentId === profileQuery.data.id
    ) {
      return savedUpdatedAtOverride.updatedAt;
    }
    return profileQuery.data.updatedAt ?? updatedAtFallbackQuery.data ?? null;
  }, [profileQuery.data, savedUpdatedAtOverride, updatedAtFallbackQuery.data]);

  const loadedForm: LoadedFormValues | null = useMemo(() => {
    if (!resident) return null;
    const initialGender: ResidentGender =
      resident.gender ??
      (resident.propertyGender === 'girls' ? 'female' : 'male');
    const normalizedPhone = normalizeIndianPhoneDigits(resident.phone_number);
    const initialPhone = normalizedPhone || (resident.phone_number || '').trim();
    const initialJoining = resident.joining_date || formatLocalIsoDate();

    return {
      fullName: resident.full_name.trim(),
      gender: initialGender,
      roomNumber: resident.room_number.trim(),
      bedLabel: (resident.bed_label || '').trim(),
      phoneNumber: initialPhone,
      joiningDate: initialJoining,
      monthlyRent: paiseToRupeesInput(resident.monthly_rent_paise),
      depositAmount: paiseToRupeesInput(resident.deposit_paise),
      emergencyContact: (resident.emergency_contact || '').trim(),
      notes: (resident.notes || '').trim(),
    };
  }, [resident]);

  const activeEdits = useMemo(
    () => (formDraft.residentId === (resident?.id ?? '') ? formDraft.edits : {}),
    [formDraft, resident?.id]
  );

  const fullName = activeEdits.fullName ?? loadedForm?.fullName ?? '';
  const gender = activeEdits.gender ?? loadedForm?.gender ?? 'male';
  const roomNumber = activeEdits.roomNumber ?? loadedForm?.roomNumber ?? '';
  const bedLabel = activeEdits.bedLabel ?? loadedForm?.bedLabel ?? '';
  const phoneNumber = activeEdits.phoneNumber ?? loadedForm?.phoneNumber ?? '';
  const joiningDate =
    activeEdits.joiningDate ?? loadedForm?.joiningDate ?? formatLocalIsoDate();
  const monthlyRent = activeEdits.monthlyRent ?? loadedForm?.monthlyRent ?? '';
  const depositAmount =
    activeEdits.depositAmount ?? loadedForm?.depositAmount ?? '';
  const emergencyContact =
    activeEdits.emergencyContact ?? loadedForm?.emergencyContact ?? '';
  const notes = activeEdits.notes ?? loadedForm?.notes ?? '';

  const setField = useCallback(
    <K extends keyof LoadedFormValues>(key: K, value: LoadedFormValues[K]) => {
      const targetId = resident?.id ?? '';
      setFormDraft((prev) => ({
        residentId: targetId,
        edits: {
          ...(prev.residentId === targetId ? prev.edits : {}),
          [key]: value,
        },
      }));
      setErrorMessage(null);
      setSuccessMessage(null);
    },
    [resident?.id]
  );

  // Refs used exclusively inside effects/callbacks (never read/written during render)
  const isScreenFocusedRef = useRef(false);
  const initialResidentPropertyIdRef = useRef<string | null>(null);
  const initialSelectedPropertyIdRef = useRef<string | null>(null);
  const prevSelectedPropertyIdRef = useRef<string | null>(null);
  const hasExitedForPropertySwitchRef = useRef(false);

  useEffect(() => {
    if (resident?.property_id && !initialResidentPropertyIdRef.current) {
      initialResidentPropertyIdRef.current = resident.property_id;
    }
  }, [resident?.property_id]);

  useFocusEffect(
    useCallback(() => {
      isScreenFocusedRef.current = true;
      const initialPropId = initialResidentPropertyIdRef.current;
      const startSelectedId = initialSelectedPropertyIdRef.current;
      if (
        initialPropId &&
        selectedPropertyId &&
        startSelectedId &&
        selectedPropertyId !== startSelectedId &&
        selectedPropertyId !== initialPropId &&
        !hasExitedForPropertySwitchRef.current
      ) {
        hasExitedForPropertySwitchRef.current = true;
        router.replace('/residents-directory' as unknown as Href);
      }
      return () => {
        isScreenFocusedRef.current = false;
      };
    }, [selectedPropertyId])
  );

  // Property-switch discard guard: discard unsaved edits & exit if active property changes while open
  useEffect(() => {
    if (!selectedPropertyId) return;

    if (!initialSelectedPropertyIdRef.current) {
      initialSelectedPropertyIdRef.current = selectedPropertyId;
    }

    const prevPropId = prevSelectedPropertyIdRef.current;
    prevSelectedPropertyIdRef.current = selectedPropertyId;

    const residentPropId =
      initialResidentPropertyIdRef.current ?? resident?.property_id ?? null;
    if (!residentPropId) return;
    if (!isScreenFocusedRef.current || hasExitedForPropertySwitchRef.current) {
      return;
    }

    if (
      prevPropId &&
      prevPropId !== selectedPropertyId &&
      selectedPropertyId !== residentPropId
    ) {
      hasExitedForPropertySwitchRef.current = true;
      router.replace('/residents-directory' as unknown as Href);
    }
  }, [selectedPropertyId, resident?.property_id]);

  const hasChanges = useMemo(() => {
    if (!resident || !loadedForm) return false;
    return (
      fullName.trim() !== loadedForm.fullName ||
      gender !== loadedForm.gender ||
      roomNumber.trim() !== loadedForm.roomNumber ||
      bedLabel.trim() !== loadedForm.bedLabel ||
      phoneNumber.trim() !== loadedForm.phoneNumber ||
      joiningDate.trim() !== loadedForm.joiningDate ||
      monthlyRent.trim() !== loadedForm.monthlyRent ||
      depositAmount.trim() !== loadedForm.depositAmount ||
      emergencyContact.trim() !== loadedForm.emergencyContact ||
      notes.trim() !== loadedForm.notes
    );
  }, [
    resident,
    loadedForm,
    fullName,
    gender,
    roomNumber,
    bedLabel,
    phoneNumber,
    joiningDate,
    monthlyRent,
    depositAmount,
    emergencyContact,
    notes,
  ]);

  const activePropertyGender: PropertyGenderType = useMemo(() => {
    if (!resident) return 'coed';
    const ctxProp = properties.find((p) => p.id === resident.property_id);
    return (
      ctxProp?.gender_type ??
      inferPropertyGender(resident.propertyName, resident.propertyGender)
    );
  }, [properties, resident]);

  const duplicatePhoneResident = useMemo(() => {
    if (!resident) return null;
    const normalized = normalizeIndianPhoneDigits(phoneNumber);
    if (!normalized) return null;
    const peers = peersQuery.data ?? [];
    return (
      peers.find(
        (r) =>
          r.id !== resident.id &&
          normalizeIndianPhoneDigits(r.phone_number) === normalized
      ) ?? null
    );
  }, [peersQuery.data, phoneNumber, resident]);

  const refetchProfile = profileQuery.refetch;
  const refetchPeers = peersQuery.refetch;

  const handleReloadLatest = useCallback(() => {
    clearError();
    setSuccessMessage(null);
    setFormDraft({ residentId: '', edits: {} });
    setSavedUpdatedAtOverride(null);
    setRoomRefreshSignal((n) => n + 1);
    void Promise.all([refetchProfile(), refetchPeers()]);
  }, [clearError, refetchPeers, refetchProfile]);

  const handleBack = () => {
    const exit = () => {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/residents-directory' as unknown as Href);
      }
    };

    if (hasChanges) {
      Alert.alert(
        'Unsaved Changes',
        'You have unsaved changes. Are you sure you want to discard them?',
        [
          { text: 'Stay Here', style: 'cancel' },
          { text: 'Discard & Exit', style: 'destructive', onPress: exit },
        ]
      );
    } else {
      exit();
    }
  };

  const handleSave = async () => {
    if (!user?.id) {
      Alert.alert(
        'Authentication Required',
        'You must be signed in as an owner.'
      );
      return;
    }
    if (!resident) {
      Alert.alert('Error', 'Resident details not loaded.');
      return;
    }

    // Defense-in-depth property-switch guard
    const startSelectedId = initialSelectedPropertyIdRef.current;
    if (
      selectedPropertyId &&
      startSelectedId &&
      selectedPropertyId !== startSelectedId &&
      selectedPropertyId !== resident.property_id
    ) {
      router.replace('/residents-directory' as unknown as Href);
      return;
    }

    const trimmedName = fullName.trim();
    const trimmedRoom = roomNumber.trim();
    const trimmedBed = bedLabel.trim();
    const phoneValidation = validateIndianPhone(phoneNumber);
    const trimmedJoiningDate = joiningDate.trim();
    const rentParsed = parseRupeesToPaiseOrZero(monthlyRent);
    const depositParsed = parseRupeesToPaiseOrZero(depositAmount);
    const trimmedEmergency = emergencyContact.trim();
    const trimmedNotes = notes.trim();

    if (!trimmedName) {
      showFormError('Full name cannot be empty.');
      return;
    }
    if (!trimmedRoom) {
      showFormError('Please select a room and bed.');
      return;
    }
    if (trimmedRoom !== resident.room_number && !trimmedBed) {
      showFormError('Please select a free bed in the chosen room.');
      return;
    }
    if (!phoneValidation.valid) {
      showFormError(
        phoneValidation.error ||
          'Please enter a valid 10-digit mobile number.'
      );
      return;
    }
    if (!isValidIsoDate(trimmedJoiningDate)) {
      showFormError('Please select a valid joining date.');
      return;
    }
    if (!rentParsed.valid) {
      showFormError('Please enter a valid monthly rent amount in ₹.');
      return;
    }
    if (!depositParsed.valid) {
      showFormError('Please enter a valid security deposit amount in ₹.');
      return;
    }
    if (updateResidentMutation.isPending) return;

    clearError();
    setSuccessMessage(null);

    try {
      const patch: ResidentUpdatePatch = {
        full_name: trimmedName,
        room_number: trimmedRoom,
        bed_label: trimmedBed || null,
        phone_number: phoneValidation.normalized10,
        gender,
        joining_date: trimmedJoiningDate,
        monthly_rent_paise: rentParsed.paise,
        deposit_paise: depositParsed.paise,
        emergency_contact: trimmedEmergency || null,
        notes: trimmedNotes || null,
      };

      const outcome = await updateResidentMutation.mutateAsync({
        residentId: resident.id,
        propertyId: resident.property_id,
        loadedUpdatedAt,
        patch,
      });

      if (outcome.status === 'stale') {
        Alert.alert(
          'Updated Elsewhere',
          outcome.message ||
            'This resident was updated on another device. Reload the latest details before saving.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Reload Latest', onPress: handleReloadLatest },
          ]
        );
        return;
      }

      if (
        outcome.status === 'bed_taken' ||
        outcome.status === 'gender_mismatch'
      ) {
        setRoomRefreshSignal((n) => n + 1);
        showFormError(outcome.message);
        Alert.alert(
          outcome.status === 'bed_taken'
            ? 'Bed No Longer Available'
            : 'Gender Policy Mismatch',
          outcome.message
        );
        return;
      }

      setSavedUpdatedAtOverride({
        residentId: resident.id,
        updatedAt: outcome.updatedAt,
      });
      setFormDraft({ residentId: resident.id, edits: {} });
      setSuccessMessage('Resident details updated successfully.');

      showToast(`${trimmedName}'s details updated.`);
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/residents-directory' as unknown as Href);
      }
    } catch (err: unknown) {
      const msg = extractErrorMessage(err, 'Operation failed. Please try again.');
      console.error('[EditResident] Update error:', err);
      showFormError(`Update Failed: ${msg}`);
    }
  };

  const handleLinkStudent = async () => {
    if (!user?.id || !resident || linkStudentMutation.isPending) return;

    const trimmedEmail = studentEmail.trim().toLowerCase();
    if (!trimmedEmail) {
      showFormError('Please enter the resident account email address.');
      return;
    }
    if (!isValidResidentEmail(trimmedEmail)) {
      showFormError('Please enter a valid email address.');
      return;
    }

    clearError();
    setSuccessMessage(null);

    try {
      const res = await linkStudentMutation.mutateAsync({
        residentId: resident.id,
        email: trimmedEmail,
      });
      const successMsg = res.message || 'Resident account linked successfully.';
      setSuccessMessage(successMsg);
      setStudentEmail('');
      showToast(successMsg);
    } catch (err: unknown) {
      const msg = extractErrorMessage(err, 'Operation failed. Please try again.');
      showFormError(msg);
    }
  };

  const performUnlink = async () => {
    if (!user?.id || !resident || unlinkStudentMutation.isPending) return;

    clearError();
    setSuccessMessage(null);

    try {
      const res = await unlinkStudentMutation.mutateAsync(resident.id);
      const successMsg =
        res.message || 'Resident account unlinked successfully.';
      setSuccessMessage(successMsg);
      showToast(successMsg);
    } catch (err: unknown) {
      const msg = extractErrorMessage(err, 'Operation failed. Please try again.');
      showFormError(msg);
    }
  };

  const handleConfirmUnlink = () => {
    if (!resident) return;

    Alert.alert(
      'Unlink Resident Account?',
      `Are you sure you want to unlink the resident account from ${resident.full_name} (Room ${resident.room_number})?\n\n• The resident will no longer have access to this room in their portal.\n• Historical billing and gate logs remain untouched.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Unlink Account', style: 'destructive', onPress: performUnlink },
      ]
    );
  };

  const performDeactivation = async () => {
    if (!resident || !user?.id || checkoutMutation.isPending) return;

    clearError();
    setSuccessMessage(null);

    try {
      await checkoutMutation.mutateAsync({
        residentId: resident.id,
        propertyId: resident.property_id,
        leavingDateIso: getIstCalendarParts().isoDate,
        generateFinalBill: false,
        finalBillPaise: 0,
      });

      showToast(
        `${resident.full_name} deactivated. Historical records preserved.`
      );
      router.replace('/(tabs)');
    } catch (err: unknown) {
      const msg = extractErrorMessage(err, 'Operation failed. Please try again.');
      showFormError(`Deactivation Failed: ${msg}`);
    }
  };

  const handleConfirmDeactivate = () => {
    if (!resident) return;

    Alert.alert(
      'Deactivate Resident?',
      `Are you sure you want to deactivate ${resident.full_name} (Room ${resident.room_number})?\n\n• They will no longer appear in active attendance lists and any active washing machine session is released.\n• All previous payments, receipts, unpaid bills, and gate history are strictly preserved.\n• This action does NOT delete any historical data.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Deactivate Resident',
          style: 'destructive',
          onPress: performDeactivation,
        },
      ]
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <OwnerHeader title="Edit Resident" showBack onBack={handleBack} />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={OwnerTheme.colors.primary} />
          <Text style={styles.loadingText}>Loading resident details...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const displayErrorMessage =
    errorMessage ??
    (!id
      ? 'No resident ID provided.'
      : profileQuery.error
        ? `Failed to load resident: ${profileQuery.error.message}`
        : null);
  const displayIsLoadError =
    isLoadError || (Boolean(id) && Boolean(profileQuery.error));

  const isLinked = Boolean(resident?.profile_id);

  return (
    <SafeAreaView style={styles.safeArea}>
      <OwnerHeader
        title="Edit Resident"
        subtitle={
          resident
            ? `${resident.full_name} • Room ${resident.room_number}${
                resident.bed_label ? ` (${resident.bed_label})` : ''
              }`
            : ''
        }
        showBack
        onBack={handleBack}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
        style={styles.flexOne}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled">
          {displayErrorMessage &&
            (displayIsLoadError || (!resident && Boolean(id)) ? (
              <ErrorState
                message={displayErrorMessage}
                onRetry={handleReloadLatest}
              />
            ) : (
              <ResidentValidationBanner
                message={displayErrorMessage}
                onDismiss={clearError}
              />
            ))}

          {successMessage && (
            <View style={styles.successBanner}>
              <CheckCircle2 size={16} color={OwnerTheme.colors.success} />
              <Text style={styles.successBannerText}>{successMessage}</Text>
            </View>
          )}

          {resident ? (
            <>
              <EditResidentInfoSection
                residentId={resident.id}
                propertyId={resident.property_id}
                propertyName={resident.propertyName}
                activePropertyGender={activePropertyGender}
                isActive={resident.is_active}
                fullName={fullName}
                gender={gender}
                roomNumber={roomNumber}
                bedLabel={bedLabel}
                roomRefreshSignal={roomRefreshSignal}
                phoneNumber={phoneNumber}
                duplicatePhoneResident={duplicatePhoneResident}
                joiningDate={joiningDate}
                monthlyRent={monthlyRent}
                depositAmount={depositAmount}
                emergencyContact={emergencyContact}
                notes={notes}
                hasChanges={hasChanges}
                saving={saving}
                onChangeFullName={(val) => setField('fullName', val)}
                onSelectGender={(val) => setField('gender', val)}
                onSelectRoomBed={(room, bed) => {
                  setField('roomNumber', room);
                  setField('bedLabel', bed);
                }}
                onChangePhoneNumber={(val) => setField('phoneNumber', val)}
                onOpenDatePicker={() => setShowDatePicker(true)}
                onChangeMonthlyRent={(val) => setField('monthlyRent', val)}
                onChangeDepositAmount={(val) => setField('depositAmount', val)}
                onChangeEmergencyContact={(val) =>
                  setField('emergencyContact', val)
                }
                onChangeNotes={(val) => setField('notes', val)}
                onSave={handleSave}
              />

              <EditResidentPortalSection
                isLinked={isLinked}
                linkedProfileName={resident.profile?.full_name}
                studentEmail={studentEmail}
                unlinking={unlinking}
                linking={linking}
                onChangeEmail={(val) => {
                  setStudentEmail(val);
                  setErrorMessage(null);
                }}
                onUnlink={handleConfirmUnlink}
                onLink={handleLinkStudent}
              />

              <EditResidentDangerZone
                isActive={resident.is_active}
                deactivating={deactivating}
                onDeactivate={handleConfirmDeactivate}
              />
            </>
          ) : null}

          <View style={styles.bottomSpacer} />
        </ScrollView>
      </KeyboardAvoidingView>

      <CalendarDatePickerModal
        visible={showDatePicker}
        value={joiningDate}
        title="Select Joining Date"
        onSelect={(iso) => setField('joiningDate', iso)}
        onClose={() => setShowDatePicker(false)}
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
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
    gap: 16,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: OwnerTheme.colors.textSecondary,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: OwnerTheme.colors.successLight,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: OwnerTheme.radius.md,
    padding: 12,
  },
  successBannerText: {
    fontSize: 13,
    fontWeight: '500',
    color: OwnerTheme.colors.success,
  },
  bottomSpacer: {
    height: 40,
  },
});
