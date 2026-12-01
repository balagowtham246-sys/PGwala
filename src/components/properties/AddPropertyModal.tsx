import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { X } from 'lucide-react-native';

import { OwnerTheme } from '@/constants/theme';
import { PropertyItem, PropertyMetaInput } from '@/context/property-context';
import { extractErrorMessage } from '@/lib/error-utils';
import { PropertyGenderType } from '@/lib/ux-utils';
import { OwnerSharedStyles } from '@/components/ui/owner';
import { GenderSelector, parseTotalBeds } from './PropertyEditForm';

export interface AddPropertyModalProps {
  visible: boolean;
  onClose: () => void;
  onCreate: (
    name: string,
    address: string | undefined,
    meta: PropertyMetaInput
  ) => Promise<PropertyItem>;
  onCreated: (created: PropertyItem) => void;
}

export function AddPropertyModal({
  visible,
  onClose,
  onCreate,
  onCreated,
}: AddPropertyModalProps) {
  const [newPgName, setNewPgName] = useState('');
  const [newPgAddress, setNewPgAddress] = useState('');
  const [newPgGender, setNewPgGender] = useState<PropertyGenderType>('coed');
  const [newPgTotalBeds, setNewPgTotalBeds] = useState('');
  const [creating, setCreating] = useState(false);

  const resetForm = () => {
    setNewPgName('');
    setNewPgAddress('');
    setNewPgGender('coed');
    setNewPgTotalBeds('');
  };

  const handleClose = () => {
    if (creating) return;
    resetForm();
    onClose();
  };

  const handleSubmit = async () => {
    const trimmed = newPgName.trim();
    if (!trimmed) {
      Alert.alert('Required', 'Please enter a PG name.');
      return;
    }

    try {
      setCreating(true);
      const created = await onCreate(trimmed, newPgAddress.trim() || undefined, {
        gender_type: newPgGender,
        total_beds: parseTotalBeds(newPgTotalBeds),
      });
      resetForm();
      onCreated(created);
    } catch (err: unknown) {
      const msg = extractErrorMessage(err, 'Could not add property.');
      Alert.alert('Failed', msg);
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}>
      <KeyboardAvoidingView
        style={OwnerSharedStyles.modalOverlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityLabel="Close add property modal"
          onPress={handleClose}
        />
        <View style={[OwnerSharedStyles.modalCard, styles.modalCardSizing]}>
          <View style={styles.modalHeader}>
            <Text style={OwnerSharedStyles.modalTitle}>
              Add New PG Property
            </Text>
            <Pressable hitSlop={8} onPress={handleClose}>
              <X size={20} color={OwnerTheme.colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={styles.modalScroll}>
            <View style={styles.fieldGroup}>
              <Text style={OwnerSharedStyles.inputLabel}>PG Name *</Text>
              <TextInput
                style={OwnerSharedStyles.textInput}
                value={newPgName}
                onChangeText={setNewPgName}
                placeholder="e.g. Sunrise Girls PG"
                placeholderTextColor={OwnerTheme.colors.textMuted}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={OwnerSharedStyles.inputLabel}>
                Property Gender Type
              </Text>
              <GenderSelector
                value={newPgGender}
                onChange={setNewPgGender}
                disabled={creating}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={OwnerSharedStyles.inputLabel}>Total Beds</Text>
              <TextInput
                style={OwnerSharedStyles.textInput}
                value={newPgTotalBeds}
                onChangeText={(val) =>
                  setNewPgTotalBeds(val.replace(/[^0-9]/g, ''))
                }
                placeholder="e.g. 40"
                placeholderTextColor={OwnerTheme.colors.textMuted}
                keyboardType="number-pad"
                maxLength={5}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={OwnerSharedStyles.inputLabel}>
                Address / Location (Optional)
              </Text>
              <TextInput
                style={[OwnerSharedStyles.textInput, OwnerSharedStyles.textArea]}
                value={newPgAddress}
                onChangeText={setNewPgAddress}
                placeholder="e.g. 45 Green Avenue, Anna Nagar, Chennai"
                placeholderTextColor={OwnerTheme.colors.textMuted}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
              />
            </View>
          </ScrollView>

          <View style={styles.modalBtnRow}>
            <Pressable
              style={styles.modalCancelBtn}
              disabled={creating}
              onPress={handleClose}>
              <Text style={styles.modalCancelBtnText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[
                styles.modalConfirmBtn,
                creating && styles.disabledOpacity,
              ]}
              disabled={creating}
              onPress={handleSubmit}>
              {creating ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.modalConfirmBtnText}>Create PG</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalCardSizing: {
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modalScroll: {
    maxHeight: 460,
  },
  fieldGroup: {
    marginTop: 10,
  },
  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 18,
  },
  modalCancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: OwnerTheme.radius.md,
    backgroundColor: '#F1F5F9',
  },
  modalCancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
  },
  modalConfirmBtn: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: OwnerTheme.radius.md,
    backgroundColor: OwnerTheme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalConfirmBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  disabledOpacity: {
    opacity: 0.6,
  },
});
