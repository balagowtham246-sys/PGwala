import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { AlertTriangle, Building2 } from 'lucide-react-native';

import { OwnerTheme } from '@/constants/theme';
import {
  formatPropertyGenderLabel,
  inferPropertyGender,
  PropertyGenderType,
  ResidentGender,
} from '@/lib/ux-utils';
import {
  ResidentGenderField,
  ResidentJoiningDateField,
  ResidentPhoneField,
  ResidentRentDepositRow,
} from '@/components/residents/ResidentFormSections';
import { RoomBedPicker } from '@/components/residents/RoomBedPicker';
import { OwnerSharedStyles, PrimaryButton } from '@/components/ui/owner';

export interface PropertyOption {
  id: string;
  name: string;
  gender_type?: PropertyGenderType | null;
}

export function AddResidentStepProgress({
  currentStep,
}: {
  currentStep: 1 | 2;
}) {
  return (
    <View style={styles.progressRow}>
      <View style={[styles.progressStep, styles.progressStepActive]}>
        <Text style={styles.progressStepTextActive}>1</Text>
        <Text style={styles.progressStepLabelActive}>Resident Info</Text>
      </View>
      <View style={styles.progressDivider} />
      <View
        style={[
          styles.progressStep,
          currentStep === 2 && styles.progressStepActive,
        ]}>
        <Text
          style={[
            styles.progressStepText,
            currentStep === 2 && styles.progressStepTextActive,
          ]}>
          2
        </Text>
        <Text
          style={[
            styles.progressStepLabel,
            currentStep === 2 && styles.progressStepLabelActive,
          ]}>
          Account Setup
        </Text>
      </View>
    </View>
  );
}

export interface AddResidentDetailsStepProps {
  fullName: string;
  gender: ResidentGender;
  compatibleProperties: PropertyOption[];
  activeProperty: PropertyOption | null;
  roomNumber: string;
  bedLabel: string;
  roomRefreshSignal: number;
  phoneNumber: string;
  duplicatePhoneResident: { full_name: string; room_number: string } | null;
  joiningDate: string;
  monthlyRent: string;
  depositAmount: string;
  emergencyContact: string;
  onChangeFullName: (val: string) => void;
  onSelectGender: (next: ResidentGender) => void;
  onSelectProperty: (propId: string) => void;
  onSelectRoomBed: (room: string, bed: string) => void;
  onChangePhoneNumber: (val: string) => void;
  onOpenDatePicker: () => void;
  onChangeMonthlyRent: (val: string) => void;
  onChangeDepositAmount: (val: string) => void;
  onChangeEmergencyContact: (val: string) => void;
  onNext: () => void;
}

export function AddResidentDetailsStep({
  fullName,
  gender,
  compatibleProperties,
  activeProperty,
  roomNumber,
  bedLabel,
  roomRefreshSignal,
  phoneNumber,
  duplicatePhoneResident,
  joiningDate,
  monthlyRent,
  depositAmount,
  emergencyContact,
  onChangeFullName,
  onSelectGender,
  onSelectProperty,
  onSelectRoomBed,
  onChangePhoneNumber,
  onOpenDatePicker,
  onChangeMonthlyRent,
  onChangeDepositAmount,
  onChangeEmergencyContact,
  onNext,
}: AddResidentDetailsStepProps) {
  return (
    <View style={styles.formCard}>
      <Text style={styles.formSectionTitle}>Personal & Room Details</Text>

      {/* Full Name */}
      <View style={styles.inputGroup}>
        <Text style={OwnerSharedStyles.inputLabel}>Full Name *</Text>
        <TextInput
          style={OwnerSharedStyles.textInput}
          placeholder="e.g. Arun Kumar"
          placeholderTextColor={OwnerTheme.colors.textMuted}
          value={fullName}
          onChangeText={onChangeFullName}
          autoCapitalize="words"
        />
      </View>

      <ResidentGenderField gender={gender} onSelect={onSelectGender} />

      {/* Property Selector (filtered by gender) */}
      <View style={styles.inputGroup}>
        <Text style={OwnerSharedStyles.inputLabel}>PG Property *</Text>
        {compatibleProperties.length > 0 ? (
          <View style={styles.propertyChipWrap}>
            {compatibleProperties.map((prop) => {
              const isSelected = prop.id === activeProperty?.id;
              const pgGenderLabel = formatPropertyGenderLabel(
                inferPropertyGender(prop.name, prop.gender_type)
              );
              return (
                <Pressable
                  key={prop.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => onSelectProperty(prop.id)}
                  style={[
                    styles.propertyChip,
                    isSelected && styles.propertyChipActive,
                  ]}>
                  <Building2
                    size={14}
                    color={
                      isSelected
                        ? OwnerTheme.colors.primary
                        : OwnerTheme.colors.textSecondary
                    }
                  />
                  <Text
                    style={[
                      styles.propertyChipText,
                      isSelected && styles.propertyChipTextActive,
                    ]}
                    numberOfLines={1}>
                    {prop.name}
                  </Text>
                  <View style={styles.propertyTag}>
                    <Text style={styles.propertyTagText}>{pgGenderLabel}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <View style={styles.warningBox}>
            <AlertTriangle
              size={16}
              color={OwnerTheme.colors.warning}
              style={styles.warningIcon}
            />
            <View style={styles.flexOne}>
              <Text style={styles.warningText}>
                No compatible PG property matches{' '}
                {gender === 'female'
                  ? 'Female'
                  : gender === 'male'
                    ? 'Male'
                    : 'Other'}{' '}
                residents. Update a property&apos;s gender type or add a Co-ed
                property in PG Properties.
              </Text>
              <Pressable
                onPress={() => router.push('/owner-properties')}
                style={styles.warningLinkBtn}>
                <Text style={styles.warningActionLink}>
                  Open PG Properties →
                </Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>

      {/* Unified Room & Bed Picker */}
      {activeProperty ? (
        <View style={styles.pickerGroup}>
          <RoomBedPicker
            propertyId={activeProperty.id}
            propertyGender={inferPropertyGender(
              activeProperty.name,
              activeProperty.gender_type
            )}
            residentGender={gender}
            selectedRoomNumber={roomNumber}
            selectedBedLabel={bedLabel}
            refreshSignal={roomRefreshSignal}
            onSelect={onSelectRoomBed}
          />
        </View>
      ) : null}

      <ResidentPhoneField
        value={phoneNumber}
        onChangeText={onChangePhoneNumber}
        duplicatePhoneResident={duplicatePhoneResident}
      />

      <ResidentJoiningDateField
        joiningDate={joiningDate}
        onOpenPicker={onOpenDatePicker}
      />

      <ResidentRentDepositRow
        monthlyRent={monthlyRent}
        depositAmount={depositAmount}
        onChangeRent={onChangeMonthlyRent}
        onChangeDeposit={onChangeDepositAmount}
      />

      {/* Emergency Contact (Optional) */}
      <View style={styles.inputGroup}>
        <Text style={OwnerSharedStyles.inputLabel}>Emergency Contact</Text>
        <TextInput
          style={OwnerSharedStyles.textInput}
          placeholder="Parent / guardian phone or name (optional)"
          placeholderTextColor={OwnerTheme.colors.textMuted}
          value={emergencyContact}
          onChangeText={onChangeEmergencyContact}
        />
      </View>

      <PrimaryButton
        label="Next: Account Setup"
        onPress={onNext}
        disabled={!activeProperty}
        style={styles.nextButton}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  progressStep: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressStepActive: {},
  progressStepText: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
    color: OwnerTheme.colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 24,
  },
  progressStepTextActive: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: OwnerTheme.colors.primary,
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 24,
  },
  progressStepLabel: {
    fontSize: 13,
    color: OwnerTheme.colors.textSecondary,
    fontWeight: '500',
  },
  progressStepLabelActive: {
    fontSize: 13,
    color: OwnerTheme.colors.primary,
    fontWeight: '700',
  },
  progressDivider: {
    width: 32,
    height: 2,
    backgroundColor: OwnerTheme.colors.border,
    marginHorizontal: 12,
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: OwnerTheme.radius.card,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    padding: 20,
  },
  formSectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: OwnerTheme.colors.textPrimary,
    marginBottom: 4,
  },
  inputGroup: {
    marginBottom: 16,
  },
  pickerGroup: {
    marginBottom: 16,
  },
  propertyChipWrap: {
    gap: 8,
  },
  propertyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: OwnerTheme.radius.md,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    backgroundColor: '#FAFAFA',
  },
  propertyChipActive: {
    borderColor: OwnerTheme.colors.primary,
    backgroundColor: OwnerTheme.colors.primaryLight,
  },
  propertyChipText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: OwnerTheme.colors.textPrimary,
  },
  propertyChipTextActive: {
    color: OwnerTheme.colors.primary,
    fontWeight: '700',
  },
  propertyTag: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    borderRadius: OwnerTheme.radius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  propertyTagText: {
    fontSize: 11,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: OwnerTheme.radius.md,
    backgroundColor: OwnerTheme.colors.warningLight,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  warningIcon: {
    marginTop: 1,
  },
  warningText: {
    flex: 1,
    fontSize: 12,
    color: '#92400E',
    lineHeight: 17,
    fontWeight: '500',
  },
  warningLinkBtn: {
    marginTop: 6,
  },
  warningActionLink: {
    fontSize: 12,
    fontWeight: '700',
    color: OwnerTheme.colors.primary,
  },
  nextButton: {
    marginTop: 8,
  },
});
