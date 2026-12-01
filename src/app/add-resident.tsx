import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Href,
  router,
  useFocusEffect,
  useLocalSearchParams,
} from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

import { OwnerTheme } from '@/constants/theme';
import { useAuth } from '@/context/auth-context';
import { useProperty } from '@/context/property-context';
import { useCreateResidentAccountMutation } from '@/hooks/use-edit-resident-queries';
import { useActiveResidentPeersQuery } from '@/hooks/use-residents';
import { extractErrorMessage } from '@/lib/error-utils';
import { queryKeys } from '@/lib/query-keys';
import { supabase } from '@/lib/supabase';
import {
  formatLocalIsoDate,
  inferPropertyGender,
  isPropertyCompatibleWithGender,
  isValidIsoDate,
  normalizeIndianPhoneDigits,
  ResidentGender,
  validateIndianPhone,
} from '@/lib/ux-utils';
import {
  AddResidentDetailsStep,
  AddResidentStepProgress,
  PropertyOption,
} from '@/components/residents/AddResidentDetailsStep';
import {
  formatCreateResidentError,
  generateRandomPassword,
  isMissingColumnError,
  isValidResidentEmail,
  parseOptionalRupeesToPaise,
} from '@/components/residents/resident-form-utils';
import {
  AddResidentAccountStep,
  AddResidentSuccessView,
} from '@/components/residents/ResidentFormSections';
import { ResidentValidationBanner } from '@/components/residents/ResidentValidationBanner';
import { CalendarDatePickerModal } from '@/components/ui/calendar-date-picker-modal';
import { ErrorState, OwnerHeader } from '@/components/ui/owner';

export default function AddResidentScreen() {
  const { user, profile } = useAuth();
  const { properties, selectedProperty } = useProperty();
  const routeParams = useLocalSearchParams<{
    roomNumber?: string;
    bedLabel?: string;
    fullName?: string;
    phoneNumber?: string;
    joiningDate?: string;
    depositAmount?: string;
    reservationId?: string;
  }>();
  const ownerId = user?.id;

  const [fallbackProperties, setFallbackProperties] = useState<
    PropertyOption[]
  >([]);

  // Form Step: 1 = Resident Details, 2 = Account Setup, 3 = Success Screen
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);

  // Gender & Property Selection
  const [gender, setGender] = useState<ResidentGender>(() => {
    if (selectedProperty) {
      const pgGender = inferPropertyGender(
        selectedProperty.name,
        selectedProperty.gender_type
      );
      if (pgGender === 'girls') return 'female';
    }
    return 'male';
  });
  const [selectedTargetPropertyId, setSelectedTargetPropertyId] = useState<
    string | null
  >(() => selectedProperty?.id ?? null);

  // Form Fields (pre-filled when launched from Bed Map or Reserved Bed conversion)
  const [fullName, setFullName] = useState(() =>
    typeof routeParams.fullName === 'string' ? routeParams.fullName : ''
  );
  const [roomNumber, setRoomNumber] = useState(() =>
    typeof routeParams.roomNumber === 'string' ? routeParams.roomNumber : ''
  );
  const [bedLabel, setBedLabel] = useState(() =>
    typeof routeParams.bedLabel === 'string' ? routeParams.bedLabel : ''
  );
  const [phoneNumber, setPhoneNumber] = useState(() =>
    typeof routeParams.phoneNumber === 'string' ? routeParams.phoneNumber : ''
  );
  const [joiningDate, setJoiningDate] = useState(() =>
    typeof routeParams.joiningDate === 'string' &&
    isValidIsoDate(routeParams.joiningDate)
      ? routeParams.joiningDate
      : formatLocalIsoDate()
  );
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [monthlyRent, setMonthlyRent] = useState('');
  const [depositAmount, setDepositAmount] = useState(() =>
    typeof routeParams.depositAmount === 'string'
      ? routeParams.depositAmount
      : ''
  );
  const sourceReservationId =
    typeof routeParams.reservationId === 'string' &&
    routeParams.reservationId.trim().length > 0
      ? routeParams.reservationId.trim()
      : null;
  const [emergencyContact, setEmergencyContact] = useState('');
  const [email, setEmail] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [roomRefreshSignal, setRoomRefreshSignal] = useState(0);

  // Created Resident summary for Step 3
  const [createdSummary, setCreatedSummary] = useState<{
    id: string;
    fullName: string;
    propertyName: string;
    roomNumber: string;
    bedLabel?: string;
    joiningDate: string;
    email: string;
  } | null>(null);

  // Status & Feedback
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoadError, setIsLoadError] = useState(false);

  const clearError = useCallback(() => {
    setIsLoadError(false);
    setErrorMessage(null);
  }, []);

  const showFormError = useCallback((msg: string) => {
    setIsLoadError(false);
    setErrorMessage(msg);
  }, []);

  // Load properties fallback if PropertyContext hasn't populated any
  const loadFallbackProperties = useCallback(async () => {
    if (properties.length > 0) return;

    try {
      let query = supabase
        .from('properties')
        .select('id, name, gender_type')
        .eq('is_active', true);

      if (ownerId) {
        query = query.eq('owner_id', ownerId);
      }

      const richRes = await query;
      if (richRes.error && isMissingColumnError(richRes.error)) {
        let basicQuery = supabase
          .from('properties')
          .select('id, name')
          .eq('is_active', true);
        if (ownerId) {
          basicQuery = basicQuery.eq('owner_id', ownerId);
        }
        const basicRes = await basicQuery;
        if (basicRes.error) {
          throw new Error(`Failed to load property: ${basicRes.error.message}`);
        }
        setIsLoadError(false);
        setFallbackProperties((basicRes.data as PropertyOption[]) ?? []);
        return;
      }

      if (richRes.error) {
        throw new Error(`Failed to load property: ${richRes.error.message}`);
      }

      const rows = (richRes.data as PropertyOption[]) ?? [];
      setIsLoadError(false);
      if (rows.length === 0) {
        setErrorMessage(
          'No active PG property found for your account. Please set up a property first.'
        );
      }
      setFallbackProperties(rows);
    } catch (err: unknown) {
      const msg = extractErrorMessage(err, 'Could not load properties.');
      console.error('[AddResident] Error loading properties:', err);
      setIsLoadError(true);
      setErrorMessage(msg);
    }
  }, [ownerId, properties.length]);

  useFocusEffect(
    useCallback(() => {
      loadFallbackProperties();
      setRoomRefreshSignal((n) => n + 1);
    }, [loadFallbackProperties])
  );

  const allProperties: PropertyOption[] = useMemo(() => {
    if (properties.length > 0) {
      return properties.map((p) => ({
        id: p.id,
        name: p.name,
        gender_type: p.gender_type,
      }));
    }
    return fallbackProperties;
  }, [properties, fallbackProperties]);

  const compatibleProperties = useMemo(
    () =>
      allProperties.filter((p) =>
        isPropertyCompatibleWithGender(
          inferPropertyGender(p.name, p.gender_type),
          gender
        )
      ),
    [allProperties, gender]
  );

  const activeProperty: PropertyOption | null = useMemo(() => {
    if (compatibleProperties.length === 0) return null;
    if (selectedTargetPropertyId) {
      const chosen = compatibleProperties.find(
        (p) => p.id === selectedTargetPropertyId
      );
      if (chosen) return chosen;
    }
    if (selectedProperty) {
      const activeMatch = compatibleProperties.find(
        (p) => p.id === selectedProperty.id
      );
      if (activeMatch) return activeMatch;
    }
    return compatibleProperties[0];
  }, [compatibleProperties, selectedTargetPropertyId, selectedProperty]);

  const qc = useQueryClient();
  const activePropertyId = activeProperty?.id ?? null;

  const peersQuery = useActiveResidentPeersQuery(activePropertyId);
  const existingResidents = useMemo(
    () => (activePropertyId ? (peersQuery.data ?? []) : []),
    [activePropertyId, peersQuery.data]
  );

  const duplicatePhoneResident = useMemo(() => {
    const normalized = normalizeIndianPhoneDigits(phoneNumber);
    if (!normalized) return null;
    return (
      existingResidents.find(
        (r) => normalizeIndianPhoneDigits(r.phone_number) === normalized
      ) ?? null
    );
  }, [existingResidents, phoneNumber]);

  const createResidentMutation = useCreateResidentAccountMutation(
    selectedProperty?.id
  );
  const saving = createResidentMutation.isPending;

  const handleSelectGender = (nextGender: ResidentGender) => {
    if (nextGender === gender) return;
    setGender(nextGender);
    setRoomNumber('');
    setBedLabel('');
    if (errorMessage) setErrorMessage(null);

    const nextCompatible = allProperties.filter((p) =>
      isPropertyCompatibleWithGender(
        inferPropertyGender(p.name, p.gender_type),
        nextGender
      )
    );
    const currentStillValid = nextCompatible.some(
      (p) => p.id === activeProperty?.id
    );
    if (!currentStillValid) {
      setSelectedTargetPropertyId(nextCompatible[0]?.id ?? null);
    }
  };

  const handleSelectProperty = (propId: string) => {
    if (propId === activeProperty?.id) return;
    setSelectedTargetPropertyId(propId);
    setRoomNumber('');
    setBedLabel('');
    if (errorMessage) setErrorMessage(null);
  };

  const resetForm = () => {
    setFullName('');
    setRoomNumber('');
    setBedLabel('');
    setPhoneNumber('');
    setJoiningDate(formatLocalIsoDate());
    setMonthlyRent('');
    setDepositAmount('');
    setEmergencyContact('');
    setEmail('');
    setTemporaryPassword('');
    setShowPassword(false);
    setCreatedSummary(null);
    setErrorMessage(null);
    setCurrentStep(1);
    setRoomRefreshSignal((n) => n + 1);
    if (activeProperty?.id) {
      void qc.invalidateQueries({
        queryKey: queryKeys.residents.activePeers(activeProperty.id),
      });
    }
  };

  const handleGeneratePassword = () => {
    const pw = generateRandomPassword(8);
    setTemporaryPassword(pw);
    setShowPassword(true);
  };

  const handleProceedToStep2 = () => {
    if (!activeProperty?.id) {
      showFormError(
        'Please select a compatible PG property before continuing.'
      );
      return;
    }

    const trimmedName = fullName.trim();
    const trimmedRoom = roomNumber.trim();
    const trimmedBed = bedLabel.trim();
    const trimmedJoiningDate = joiningDate.trim();
    const phoneValidation = validateIndianPhone(phoneNumber);
    const rentParsed = parseOptionalRupeesToPaise(monthlyRent);
    const depositParsed = parseOptionalRupeesToPaise(depositAmount);

    if (!trimmedName) {
      showFormError("Please enter the resident's full name.");
      return;
    }
    if (!trimmedRoom || !trimmedBed) {
      showFormError('Please select a room and free bed.');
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

    clearError();
    setCurrentStep(2);
  };

  const handleSaveResident = async () => {
    if (createResidentMutation.isPending) return;

    if (!user?.id || profile?.role !== 'owner') {
      Alert.alert(
        'Authorization Required',
        'You must be signed in as a PG owner to add residents.'
      );
      return;
    }

    if (!activeProperty?.id) {
      Alert.alert(
        'Property Required',
        'Cannot add resident without a compatible active PG property.'
      );
      return;
    }

    const trimmedName = fullName.trim();
    const trimmedRoom = roomNumber.trim();
    const trimmedBed = bedLabel.trim();
    const phoneValidation = validateIndianPhone(phoneNumber);
    const trimmedJoiningDate = joiningDate.trim();
    const rentParsed = parseOptionalRupeesToPaise(monthlyRent);
    const depositParsed = parseOptionalRupeesToPaise(depositAmount);
    const trimmedEmergency = emergencyContact.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPassword = temporaryPassword.trim();

    if (!phoneValidation.valid) {
      showFormError(
        phoneValidation.error ||
          'Please enter a valid 10-digit mobile number.'
      );
      return;
    }
    if (!trimmedEmail) {
      showFormError("Please enter the resident's login email.");
      return;
    }
    if (!isValidResidentEmail(trimmedEmail)) {
      showFormError('Please enter a valid email address.');
      return;
    }
    if (!trimmedPassword) {
      showFormError('Please provide a temporary password or tap generate.');
      return;
    }
    if (trimmedPassword.length < 6) {
      showFormError('Temporary password must be at least 6 characters.');
      return;
    }

    clearError();

    try {
      const { edgeData, createdResidentId } =
        await createResidentMutation.mutateAsync({
          propertyId: activeProperty.id,
          fullName: trimmedName,
          roomNumber: trimmedRoom,
          bedLabel: trimmedBed,
          phoneNumber: phoneValidation.normalized10,
          email: trimmedEmail,
          temporaryPassword: trimmedPassword,
          gender,
          joiningDate: trimmedJoiningDate,
          monthlyRentPaise: rentParsed.paise,
          depositPaise: depositParsed.paise,
          emergencyContact: trimmedEmergency,
          sourceReservationId,
        });

      if (createdResidentId) {
        router.replace({
          pathname: '/resident-profile',
          params: { id: createdResidentId },
        } as unknown as Href);
        return;
      }

      // Fallback Step 3 summary if Edge Function did not return a resident ID
      setCreatedSummary({
        id: createdResidentId,
        fullName: edgeData.full_name || trimmedName,
        propertyName: activeProperty.name,
        roomNumber: edgeData.room_number || trimmedRoom,
        bedLabel: trimmedBed || undefined,
        joiningDate: trimmedJoiningDate,
        email: edgeData.email || trimmedEmail,
      });

      setCurrentStep(3);
    } catch (err: unknown) {
      showFormError(formatCreateResidentError(err, trimmedEmail));
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <OwnerHeader
        title="Add Resident"
        subtitle={activeProperty?.name || 'Property'}
        showBack
        onBack={() => {
          if (currentStep === 2) {
            setCurrentStep(1);
          } else if (router.canGoBack()) {
            router.back();
          } else {
            router.replace('/(tabs)');
          }
        }}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
        style={styles.flexOne}>
        <ScrollView
          contentContainerStyle={[styles.scrollContent, styles.scrollBottomPad]}
          showsVerticalScrollIndicator={false}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled">
          {errorMessage &&
            (isLoadError && allProperties.length === 0 ? (
              <ErrorState
                message={errorMessage}
                onRetry={() => {
                  clearError();
                  void loadFallbackProperties();
                }}
              />
            ) : (
              <ResidentValidationBanner
                message={errorMessage}
                onDismiss={clearError}
              />
            ))}

          {currentStep === 3 && createdSummary ? (
            <AddResidentSuccessView
              createdSummary={createdSummary}
              onResetForm={resetForm}
            />
          ) : (
            <>
              <AddResidentStepProgress
                currentStep={currentStep === 2 ? 2 : 1}
              />

              {currentStep === 1 ? (
                <AddResidentDetailsStep
                  fullName={fullName}
                  gender={gender}
                  compatibleProperties={compatibleProperties}
                  activeProperty={activeProperty}
                  roomNumber={roomNumber}
                  bedLabel={bedLabel}
                  roomRefreshSignal={roomRefreshSignal}
                  phoneNumber={phoneNumber}
                  duplicatePhoneResident={duplicatePhoneResident}
                  joiningDate={joiningDate}
                  monthlyRent={monthlyRent}
                  depositAmount={depositAmount}
                  emergencyContact={emergencyContact}
                  onChangeFullName={(val) => {
                    setFullName(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onSelectGender={handleSelectGender}
                  onSelectProperty={handleSelectProperty}
                  onSelectRoomBed={(room, bed) => {
                    setRoomNumber(room);
                    setBedLabel(bed);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onChangePhoneNumber={(val) => {
                    setPhoneNumber(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onOpenDatePicker={() => setShowDatePicker(true)}
                  onChangeMonthlyRent={(val) => {
                    setMonthlyRent(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onChangeDepositAmount={(val) => {
                    setDepositAmount(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onChangeEmergencyContact={(val) => {
                    setEmergencyContact(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onNext={handleProceedToStep2}
                />
              ) : (
                <AddResidentAccountStep
                  email={email}
                  temporaryPassword={temporaryPassword}
                  showPassword={showPassword}
                  saving={saving}
                  onChangeEmail={(val) => {
                    setEmail(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onChangePassword={(val) => {
                    setTemporaryPassword(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onToggleShowPassword={() => setShowPassword(!showPassword)}
                  onGeneratePassword={handleGeneratePassword}
                  onBack={() => setCurrentStep(1)}
                  onSave={handleSaveResident}
                />
              )}
            </>
          )}

          <View style={styles.bottomSpacer} />
        </ScrollView>
      </KeyboardAvoidingView>

      <CalendarDatePickerModal
        visible={showDatePicker}
        value={joiningDate}
        title="Select Joining Date"
        onSelect={(iso) => {
          setJoiningDate(iso);
          if (errorMessage) setErrorMessage(null);
        }}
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
    maxWidth: 600,
    width: '100%',
    alignSelf: 'center',
  },
  scrollBottomPad: {
    paddingBottom: 140,
  },
  bottomSpacer: {
    height: 40,
  },
});
