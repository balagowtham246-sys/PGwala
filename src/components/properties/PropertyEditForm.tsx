import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Clock, CreditCard, Pencil, Wifi } from 'lucide-react-native';

import { OwnerTheme } from '@/constants/theme';
import { PropertyItem, PropertyMetaInput } from '@/context/property-context';
import { isValidUpiId } from '@/lib/upi';
import {
  formatHhMmTo12h,
  inferPropertyGender,
  PropertyGenderType,
} from '@/lib/ux-utils';
import { OwnerSharedStyles, PrimaryButton } from '@/components/ui/owner';

export const GENDER_OPTIONS: { value: PropertyGenderType; label: string }[] = [
  { value: 'coed', label: 'Co-ed' },
  { value: 'girls', label: 'Girls' },
  { value: 'boys', label: 'Boys' },
];

const CURFEW_PRESETS: { label: string; value: string | null }[] = [
  { label: 'No curfew', value: null },
  { label: '9:30 pm', value: '21:30' },
  { label: '10:00 pm', value: '22:00' },
  { label: '10:30 pm', value: '22:30' },
  { label: '11:00 pm', value: '23:00' },
];

const HH_MM_24H_REGEX = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export function normalizeHhMm24(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = HH_MM_24H_REGEX.exec(trimmed);
  if (!match) return null;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export function parseTotalBeds(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export interface GenderSelectorProps {
  value: PropertyGenderType;
  onChange: (next: PropertyGenderType) => void;
  disabled?: boolean;
}

export function GenderSelector({
  value,
  onChange,
  disabled,
}: GenderSelectorProps) {
  return (
    <View style={styles.genderRow}>
      {GENDER_OPTIONS.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: active, disabled: Boolean(disabled) }}
            disabled={disabled}
            onPress={() => onChange(opt.value)}
            style={[
              styles.genderChip,
              active && styles.genderChipActive,
              disabled && styles.disabledOpacity,
            ]}>
            <Text
              style={[
                styles.genderChipText,
                active && styles.genderChipTextActive,
              ]}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export interface PropertyEditFormProps {
  property: PropertyItem;
  onSave: (
    id: string,
    name: string,
    address: string | undefined,
    meta: PropertyMetaInput
  ) => Promise<void>;
  onValidationError: (msg: string) => void;
}

export function PropertyEditForm({
  property,
  onSave,
  onValidationError,
}: PropertyEditFormProps) {
  const [propName, setPropName] = useState(property.name);
  const [propAddress, setPropAddress] = useState(property.address || '');
  const [genderType, setGenderType] = useState<PropertyGenderType>(() =>
    inferPropertyGender(property.name, property.gender_type)
  );
  const [totalBeds, setTotalBeds] = useState(() =>
    typeof property.total_beds === 'number' && property.total_beds > 0
      ? String(property.total_beds)
      : ''
  );
  const [upiId, setUpiId] = useState(property.upi_id || '');
  const [upiError, setUpiError] = useState<string | null>(null);
  const [upiPayeeName, setUpiPayeeName] = useState(
    property.upi_payee_name || ''
  );
  const [wifiSsid, setWifiSsid] = useState(property.wifi_ssid || '');
  const [wifiPassword, setWifiPassword] = useState(
    property.wifi_password || ''
  );
  const [curfewTime, setCurfewTime] = useState(property.curfew_time || '');
  const [curfewError, setCurfewError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const validateUpiField = (raw: string): boolean => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setUpiError(null);
      return true;
    }
    if (!isValidUpiId(trimmed)) {
      setUpiError('Enter a UPI ID like name@bank');
      return false;
    }
    setUpiError(null);
    return true;
  };

  const validateCurfewField = (raw: string): boolean => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setCurfewError(null);
      return true;
    }
    if (!normalizeHhMm24(trimmed)) {
      setCurfewError('Enter 24-hour time as HH:mm (e.g. 22:00)');
      return false;
    }
    setCurfewError(null);
    return true;
  };

  const handleChangeUpiId = (next: string) => {
    setUpiId(next);
    if (upiError) {
      const trimmed = next.trim();
      if (!trimmed || isValidUpiId(trimmed)) {
        setUpiError(null);
      }
    }
  };

  const handleChangeCurfewTime = (next: string) => {
    setCurfewTime(next);
    if (curfewError) {
      const trimmed = next.trim();
      if (!trimmed || normalizeHhMm24(trimmed)) {
        setCurfewError(null);
      }
    }
  };

  const handleSave = async () => {
    const trimmed = propName.trim();
    if (!trimmed) {
      onValidationError('Property name cannot be empty.');
      return;
    }

    const upiOk = validateUpiField(upiId);
    const curfewOk = validateCurfewField(curfewTime);
    if (!upiOk || !curfewOk) {
      return;
    }

    const normalizedCurfew = normalizeHhMm24(curfewTime);
    try {
      setSaving(true);
      await onSave(property.id, trimmed, propAddress.trim() || undefined, {
        gender_type: genderType,
        total_beds: parseTotalBeds(totalBeds),
        upi_id: upiId.trim() || null,
        upi_payee_name: upiPayeeName.trim() || null,
        wifi_ssid: wifiSsid.trim() || null,
        wifi_password: wifiPassword.trim() || null,
        curfew_time: normalizedCurfew,
      });
      if (normalizedCurfew !== curfewTime.trim()) {
        setCurfewTime(normalizedCurfew ?? '');
      }
    } finally {
      setSaving(false);
    }
  };

  const normalizedCurfew = normalizeHhMm24(curfewTime);
  const curfewPreview = curfewTime.trim()
    ? formatHhMmTo12h(curfewTime.trim())
    : '';

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Pencil size={16} color={OwnerTheme.colors.primary} />
        <Text style={styles.cardTitle}>
          Edit &ldquo;{property.name}&rdquo; Details
        </Text>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={OwnerSharedStyles.inputLabel}>PG Name *</Text>
        <TextInput
          style={OwnerSharedStyles.textInput}
          value={propName}
          onChangeText={setPropName}
          placeholder="e.g. Sunrise Boys PG"
          placeholderTextColor={OwnerTheme.colors.textMuted}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={OwnerSharedStyles.inputLabel}>Property Gender Type</Text>
        <GenderSelector
          value={genderType}
          onChange={setGenderType}
          disabled={saving}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={OwnerSharedStyles.inputLabel}>Total Beds</Text>
        <TextInput
          style={OwnerSharedStyles.textInput}
          value={totalBeds}
          onChangeText={(val) => setTotalBeds(val.replace(/[^0-9]/g, ''))}
          placeholder="e.g. 40"
          placeholderTextColor={OwnerTheme.colors.textMuted}
          keyboardType="number-pad"
          maxLength={5}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={OwnerSharedStyles.inputLabel}>Address / Location</Text>
        <TextInput
          style={[OwnerSharedStyles.textInput, OwnerSharedStyles.textArea]}
          value={propAddress}
          onChangeText={setPropAddress}
          placeholder="e.g. No. 12, Near University Campus, Main Road"
          placeholderTextColor={OwnerTheme.colors.textMuted}
          multiline
          numberOfLines={3}
          textAlignVertical="top"
        />
      </View>

      {/* Payment details */}
      <View style={styles.sectionDivider} />
      <View style={styles.subSectionHeader}>
        <CreditCard size={15} color={OwnerTheme.colors.primary} />
        <Text style={styles.subSectionTitle}>Payment details</Text>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={OwnerSharedStyles.inputLabel}>UPI ID</Text>
        <TextInput
          style={[
            OwnerSharedStyles.textInput,
            upiError ? styles.textInputError : null,
          ]}
          value={upiId}
          onChangeText={handleChangeUpiId}
          onBlur={() => validateUpiField(upiId)}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          placeholder="e.g. yourpg@okaxis"
          placeholderTextColor={OwnerTheme.colors.textMuted}
          editable={!saving}
        />
        {upiError ? (
          <Text style={styles.inlineErrorText}>{upiError}</Text>
        ) : (
          <Text style={styles.fieldHelperText}>
            Residents can tap to pay directly to this UPI ID.
          </Text>
        )}
      </View>

      <View style={styles.fieldGroup}>
        <Text style={OwnerSharedStyles.inputLabel}>UPI Payee Name</Text>
        <TextInput
          style={OwnerSharedStyles.textInput}
          value={upiPayeeName}
          onChangeText={setUpiPayeeName}
          placeholder="Optional (defaults to PG name)"
          placeholderTextColor={OwnerTheme.colors.textMuted}
          editable={!saving}
        />
      </View>

      {/* PG info */}
      <View style={styles.sectionDivider} />
      <View style={styles.subSectionHeader}>
        <Wifi size={15} color={OwnerTheme.colors.primary} />
        <Text style={styles.subSectionTitle}>PG info</Text>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={OwnerSharedStyles.inputLabel}>Wi-Fi Name</Text>
        <TextInput
          style={OwnerSharedStyles.textInput}
          value={wifiSsid}
          onChangeText={setWifiSsid}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="e.g. PG_WiFi_5G"
          placeholderTextColor={OwnerTheme.colors.textMuted}
          editable={!saving}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={OwnerSharedStyles.inputLabel}>Wi-Fi Password</Text>
        <TextInput
          style={OwnerSharedStyles.textInput}
          value={wifiPassword}
          onChangeText={setWifiPassword}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Optional"
          placeholderTextColor={OwnerTheme.colors.textMuted}
          editable={!saving}
        />
      </View>

      <View style={styles.fieldGroup}>
        <View style={styles.labelWithIconRow}>
          <Clock size={13} color={OwnerTheme.colors.textSecondary} />
          <Text style={[OwnerSharedStyles.inputLabel, styles.zeroMarginBottom]}>
            Gate Curfew Time
          </Text>
        </View>

        <View style={styles.presetChipRow}>
          {CURFEW_PRESETS.map((preset) => {
            const isActive =
              preset.value === null
                ? curfewTime.trim() === ''
                : normalizedCurfew === preset.value;
            return (
              <Pressable
                key={preset.label}
                accessibilityRole="button"
                accessibilityState={{ selected: isActive, disabled: saving }}
                disabled={saving}
                onPress={() => {
                  setCurfewTime(preset.value ?? '');
                  setCurfewError(null);
                }}
                style={[
                  OwnerSharedStyles.pillChip,
                  isActive && OwnerSharedStyles.pillChipActive,
                  saving && styles.disabledOpacity,
                ]}>
                <Text
                  style={[
                    OwnerSharedStyles.pillText,
                    isActive && OwnerSharedStyles.pillTextActive,
                  ]}>
                  {preset.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.curfewInputRow}>
          <TextInput
            style={[
              OwnerSharedStyles.textInput,
              styles.curfewInput,
              curfewError ? styles.textInputError : null,
            ]}
            value={curfewTime}
            onChangeText={handleChangeCurfewTime}
            onBlur={() => validateCurfewField(curfewTime)}
            placeholder="Or 24-hr HH:mm (e.g. 22:00)"
            placeholderTextColor={OwnerTheme.colors.textMuted}
            keyboardType={
              Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'
            }
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={5}
            editable={!saving}
          />
          {curfewPreview ? (
            <View style={styles.timePreviewBadge}>
              <Text style={styles.timePreviewText}>{curfewPreview}</Text>
            </View>
          ) : null}
        </View>

        {curfewError ? (
          <Text style={styles.inlineErrorText}>{curfewError}</Text>
        ) : curfewPreview ? (
          <Text style={styles.fieldHelperText}>
            Formatted curfew: {curfewPreview}
          </Text>
        ) : (
          <Text style={styles.fieldHelperText}>
            Optional · Use 24-hour HH:mm or pick a preset above.
          </Text>
        )}
      </View>

      <PrimaryButton
        label="Save Property Details"
        onPress={handleSave}
        loading={saving}
        style={styles.saveButton}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: OwnerTheme.radius.card,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    padding: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: OwnerTheme.colors.textPrimary,
  },
  fieldGroup: {
    marginTop: 10,
  },
  textInputError: {
    borderColor: OwnerTheme.colors.danger,
    backgroundColor: '#FEF2F2',
  },
  inlineErrorText: {
    marginTop: 5,
    fontSize: 12,
    fontWeight: '600',
    color: OwnerTheme.colors.danger,
  },
  fieldHelperText: {
    marginTop: 5,
    fontSize: 12,
    color: OwnerTheme.colors.textSecondary,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: OwnerTheme.colors.borderLight,
    marginTop: 18,
    marginBottom: 14,
  },
  subSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 2,
  },
  subSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: OwnerTheme.colors.textPrimary,
  },
  labelWithIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 8,
  },
  zeroMarginBottom: {
    marginBottom: 0,
  },
  presetChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  curfewInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  curfewInput: {
    flex: 1,
  },
  timePreviewBadge: {
    paddingHorizontal: 12,
    height: 50,
    borderRadius: OwnerTheme.radius.md,
    backgroundColor: OwnerTheme.colors.primaryLight,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timePreviewText: {
    fontSize: 13,
    fontWeight: '700',
    color: OwnerTheme.colors.primary,
  },
  genderRow: {
    flexDirection: 'row',
    gap: 8,
  },
  genderChip: {
    flex: 1,
    height: 42,
    borderRadius: OwnerTheme.radius.md,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    backgroundColor: '#FAFAFA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  genderChipActive: {
    borderColor: OwnerTheme.colors.primary,
    backgroundColor: OwnerTheme.colors.primaryLight,
  },
  genderChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
  },
  genderChipTextActive: {
    color: OwnerTheme.colors.primary,
    fontWeight: '700',
  },
  disabledOpacity: {
    opacity: 0.6,
  },
  saveButton: {
    marginTop: 14,
  },
});
