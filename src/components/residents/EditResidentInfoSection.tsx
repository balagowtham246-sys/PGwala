import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { OwnerTheme } from '@/constants/theme';
import { PropertyGenderType, ResidentGender } from '@/lib/ux-utils';
import {
  ResidentGenderField,
  ResidentJoiningDateField,
  ResidentPhoneField,
  ResidentRentDepositRow,
} from '@/components/residents/ResidentFormSections';
import { RoomBedPicker } from '@/components/residents/RoomBedPicker';
import {
  OwnerSharedStyles,
  PrimaryButton,
  StatusBadge,
} from '@/components/ui/owner';

export interface EditResidentInfoSectionProps {
  residentId: string;
  propertyId: string;
  propertyName: string;
  activePropertyGender: PropertyGenderType;
  isActive: boolean;
  fullName: string;
  gender: ResidentGender;
  roomNumber: string;
  bedLabel: string;
  roomRefreshSignal: number;
  phoneNumber: string;
  duplicatePhoneResident: { full_name: string; room_number: string } | null;
  joiningDate: string;
  monthlyRent: string;
  depositAmount: string;
  emergencyContact: string;
  notes: string;
  hasChanges: boolean;
  saving: boolean;
  onChangeFullName: (val: string) => void;
  onSelectGender: (val: ResidentGender) => void;
  onSelectRoomBed: (room: string, bed: string) => void;
  onChangePhoneNumber: (val: string) => void;
  onOpenDatePicker: () => void;
  onChangeMonthlyRent: (val: string) => void;
  onChangeDepositAmount: (val: string) => void;
  onChangeEmergencyContact: (val: string) => void;
  onChangeNotes: (val: string) => void;
  onSave: () => void;
}

export function EditResidentInfoSection({
  residentId,
  propertyId,
  propertyName,
  activePropertyGender,
  isActive,
  fullName,
  gender,
  roomNumber,
  bedLabel,
  roomRefreshSignal,
  phoneNumber,
  duplicatePhoneResident,
  joiningDate,
  monthlyRent,
  depositAmount,
  emergencyContact,
  notes,
  hasChanges,
  saving,
  onChangeFullName,
  onSelectGender,
  onSelectRoomBed,
  onChangePhoneNumber,
  onOpenDatePicker,
  onChangeMonthlyRent,
  onChangeDepositAmount,
  onChangeEmergencyContact,
  onChangeNotes,
  onSave,
}: EditResidentInfoSectionProps) {
  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeader}>
        <View>
          <Text style={styles.sectionTitle}>Resident Information</Text>
          <Text style={styles.sectionSubtitle}>{propertyName}</Text>
        </View>
        <StatusBadge
          label={isActive ? 'ACTIVE' : 'INACTIVE'}
          variant={isActive ? 'success' : 'neutral'}
          size="sm"
        />
      </View>

      {/* Full Name */}
      <View style={styles.fieldGroup}>
        <Text style={OwnerSharedStyles.inputLabel}>Full Name *</Text>
        <TextInput
          style={OwnerSharedStyles.textInput}
          value={fullName}
          onChangeText={onChangeFullName}
          placeholder="e.g. Arun Kumar"
          placeholderTextColor={OwnerTheme.colors.textMuted}
          autoCapitalize="words"
        />
      </View>

      <ResidentGenderField gender={gender} onSelect={onSelectGender} />

      {/* Unified Room & Bed Picker */}
      <View style={styles.pickerGroup}>
        <RoomBedPicker
          propertyId={propertyId}
          propertyGender={activePropertyGender}
          residentGender={gender}
          selectedRoomNumber={roomNumber}
          selectedBedLabel={bedLabel}
          excludeResidentId={residentId}
          refreshSignal={roomRefreshSignal}
          onSelect={onSelectRoomBed}
        />
      </View>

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

      {/* Emergency Contact */}
      <View style={styles.fieldGroup}>
        <Text style={OwnerSharedStyles.inputLabel}>Emergency Contact</Text>
        <TextInput
          style={OwnerSharedStyles.textInput}
          value={emergencyContact}
          onChangeText={onChangeEmergencyContact}
          placeholder="Parent / guardian phone or name (optional)"
          placeholderTextColor={OwnerTheme.colors.textMuted}
        />
      </View>

      {/* Private Owner Notes */}
      <View style={styles.fieldGroup}>
        <Text style={OwnerSharedStyles.inputLabel}>Private Owner Notes</Text>
        <TextInput
          style={styles.notesInput}
          value={notes}
          onChangeText={onChangeNotes}
          placeholder="Internal remarks, ID verification details, rent concessions..."
          placeholderTextColor={OwnerTheme.colors.textMuted}
          multiline
          numberOfLines={3}
          textAlignVertical="top"
        />
        <Text style={styles.helperText}>
          Private to PG owners — never visible to the resident.
        </Text>
      </View>

      <PrimaryButton
        label="Save Changes"
        onPress={onSave}
        loading={saving}
        disabled={!hasChanges || saving}
        style={styles.saveBtn}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: OwnerTheme.radius.card,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    padding: 18,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: OwnerTheme.colors.textPrimary,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: OwnerTheme.colors.textSecondary,
    marginTop: 2,
  },
  fieldGroup: {
    marginBottom: 14,
  },
  pickerGroup: {
    marginBottom: 14,
  },
  notesInput: {
    minHeight: 88,
    borderRadius: OwnerTheme.radius.md,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: OwnerTheme.colors.textPrimary,
    backgroundColor: '#FFFFFF',
  },
  helperText: {
    fontSize: 12,
    color: OwnerTheme.colors.textSecondary,
    marginTop: 6,
  },
  saveBtn: {
    marginTop: 6,
  },
});
