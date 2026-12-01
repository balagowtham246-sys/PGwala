import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BedDouble,
  Building2,
  CheckCircle2,
  MapPin,
  Pencil,
  Trash2,
  Users,
} from 'lucide-react-native';

import { OwnerTheme } from '@/constants/theme';
import { extractErrorMessage } from '@/lib/error-utils';
import { supabase } from '@/lib/supabase';
import {
  PropertyItem,
  PropertyMetaInput,
  useProperty,
} from '@/context/property-context';
import { useToast } from '@/context/toast-context';
import { isValidUpiId } from '@/lib/upi';
import {
  formatPropertyGenderLabel,
  inferPropertyGender,
} from '@/lib/ux-utils';
import {
  ErrorState,
  OwnerHeader,
  SecondaryButton,
} from '@/components/ui/owner';
import { PropertyEditForm } from '@/components/properties/PropertyEditForm';
import { AddPropertyModal } from '@/components/properties/AddPropertyModal';

export default function OwnerPropertiesScreen() {
  const {
    properties,
    selectedProperty,
    addProperty,
    updateProperty,
    refreshProperties,
  } = useProperty();
  const { showToast } = useToast();

  const [editingPropertyId, setEditingPropertyId] = useState<string | null>(
    null
  );
  const [showAddModal, setShowAddModal] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const editingProperty =
    properties.find((p) => p.id === editingPropertyId) ??
    selectedProperty ??
    properties[0] ??
    null;

  const handleSelectForEdit = (id: string) => {
    setEditingPropertyId(id);
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const handleSaveProperty = async (
    id: string,
    name: string,
    address: string | undefined,
    meta: PropertyMetaInput
  ) => {
    try {
      setErrorMessage(null);
      setSuccessMessage(null);

      await updateProperty(id, name, address, meta);

      setSuccessMessage('Property details saved successfully.');
      showToast(`"${name}" updated.`);
    } catch (err: unknown) {
      const msg = extractErrorMessage(err, 'Failed to update property details.');
      setErrorMessage(msg);
    }
  };

  const handleCreateProperty = async (
    name: string,
    address: string | undefined,
    meta: PropertyMetaInput
  ): Promise<PropertyItem> => {
    setErrorMessage(null);
    return addProperty(name, address, meta);
  };

  const handlePropertyCreated = (created: PropertyItem) => {
    setShowAddModal(false);
    setEditingPropertyId(created.id);
    setSuccessMessage(`Added "${created.name}".`);
    showToast(`"${created.name}" has been added.`);
  };

  const handleConfirmDeleteProperty = (prop: PropertyItem) => {
    Alert.alert(
      'Delete PG Property?',
      `Permanently delete "${prop.name}"? This can only be done for empty PGs with 0 active residents.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete PG',
          style: 'destructive',
          onPress: async () => {
            try {
              const { error } = await supabase
                .from('properties')
                .delete()
                .eq('id', prop.id);
              if (error) throw error;
              await refreshProperties();
              showToast(`Deleted "${prop.name}"`);
            } catch (err: unknown) {
              Alert.alert(
                'Delete Failed',
                extractErrorMessage(err, 'Could not delete this property.')
              );
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <OwnerHeader
        title="PG Properties"
        subtitle="Edit details & capacity"
        showBack
      />

      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
          {errorMessage && (
            <ErrorState
              message={errorMessage}
              onRetry={() => setErrorMessage(null)}
            />
          )}

          {successMessage && (
            <View style={styles.successBanner}>
              <CheckCircle2 size={16} color={OwnerTheme.colors.success} />
              <Text style={styles.successBannerText}>{successMessage}</Text>
            </View>
          )}

          {/* Properties List (Select to Edit) */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Building2 size={18} color={OwnerTheme.colors.primary} />
              <Text style={styles.cardTitle}>Your PG Properties</Text>
            </View>
            <Text style={styles.cardDescription}>
              Select a property below to edit its details, gender type, and bed
              capacity.
            </Text>

            <View style={styles.propertyList}>
              {properties.map((prop) => {
                const isEditing = prop.id === editingProperty?.id;
                const resolvedGender = inferPropertyGender(
                  prop.name,
                  prop.gender_type
                );
                const genderLabel = formatPropertyGenderLabel(resolvedGender);
                const bedsCount =
                  typeof prop.total_beds === 'number' && prop.total_beds > 0
                    ? prop.total_beds
                    : 0;
                const occupiedCount = prop.active_resident_count ?? 0;
                const hasValidUpi = isValidUpiId(prop.upi_id);

                return (
                  <Pressable
                    key={prop.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${prop.name}`}
                    style={({ pressed }) => [
                      styles.propertyRow,
                      isEditing && styles.propertyRowSelected,
                      pressed && styles.cardPressed,
                    ]}
                    onPress={() => handleSelectForEdit(prop.id)}>
                    <View
                      style={[
                        styles.propertyIconWrap,
                        isEditing && styles.propertyIconWrapSelected,
                      ]}>
                      <Building2
                        size={18}
                        color={
                          isEditing
                            ? OwnerTheme.colors.primary
                            : OwnerTheme.colors.textSecondary
                        }
                      />
                    </View>

                    <View style={styles.propertyInfo}>
                      <Text
                        style={[
                          styles.propertyName,
                          isEditing && styles.propertyNameSelected,
                        ]}>
                        {prop.name}
                      </Text>

                      <View style={styles.metaRow}>
                        <View style={styles.metaItem}>
                          <Users
                            size={11}
                            color={OwnerTheme.colors.textSecondary}
                          />
                          <Text style={styles.metaText}>{genderLabel}</Text>
                        </View>
                        <Text style={styles.metaDot}>•</Text>
                        <View style={styles.metaItem}>
                          <BedDouble
                            size={11}
                            color={OwnerTheme.colors.textSecondary}
                          />
                          <Text style={styles.metaText}>
                            {bedsCount > 0
                              ? `${occupiedCount}/${bedsCount} beds`
                              : `${occupiedCount} ${occupiedCount === 1 ? 'resident' : 'residents'}`}
                          </Text>
                        </View>
                        <Text style={styles.metaDot}>•</Text>
                        <View
                          style={[
                            styles.upiBadge,
                            hasValidUpi
                              ? styles.upiBadgeActive
                              : styles.upiBadgeMissing,
                          ]}>
                          <Text
                            style={[
                              styles.upiBadgeText,
                              hasValidUpi
                                ? styles.upiBadgeTextActive
                                : styles.upiBadgeTextMissing,
                            ]}>
                            {hasValidUpi ? 'UPI Active' : 'Add UPI ID'}
                          </Text>
                        </View>
                      </View>

                      {prop.address ? (
                        <View style={styles.addressRow}>
                          <MapPin
                            size={12}
                            color={OwnerTheme.colors.textMuted}
                          />
                          <Text
                            style={styles.propertyAddress}
                            numberOfLines={1}>
                            {prop.address}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.rowActions}>
                      {occupiedCount === 0 && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Delete ${prop.name}`}
                          hitSlop={8}
                          style={styles.deleteBtn}
                          onPress={(e) => {
                            e.stopPropagation();
                            handleConfirmDeleteProperty(prop);
                          }}>
                          <Trash2 size={14} color="#DC2626" />
                        </Pressable>
                      )}
                      <View
                        style={[
                          styles.editPill,
                          isEditing && styles.editPillActive,
                        ]}>
                        <Pencil
                          size={12}
                          color={
                            isEditing ? '#FFFFFF' : OwnerTheme.colors.primary
                          }
                        />
                        <Text
                          style={[
                            styles.editPillText,
                            isEditing && styles.editPillTextActive,
                          ]}>
                          {isEditing ? 'Editing' : 'Edit'}
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <SecondaryButton
              label="+ Add Another PG Property"
              onPress={() => setShowAddModal(true)}
              style={styles.addBtn}
            />
          </View>

          {/* Edit Details of Selected Property */}
          {editingProperty && (
            <PropertyEditForm
              key={editingProperty.id}
              property={editingProperty}
              onSave={handleSaveProperty}
              onValidationError={(msg) => {
                setSuccessMessage(null);
                setErrorMessage(msg);
              }}
            />
          )}

          <View style={styles.bottomSpacer} />
        </ScrollView>
      </KeyboardAvoidingView>

      <AddPropertyModal
        visible={showAddModal}
        onClose={() => setShowAddModal(false)}
        onCreate={handleCreateProperty}
        onCreated={handlePropertyCreated}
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
    padding: 16,
    gap: 14,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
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
  cardDescription: {
    fontSize: 13,
    color: OwnerTheme.colors.textSecondary,
    marginBottom: 12,
  },
  propertyList: {
    gap: 8,
  },
  propertyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: OwnerTheme.radius.sm,
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
    backgroundColor: '#FAFAFA',
    gap: 10,
  },
  propertyRowSelected: {
    borderColor: OwnerTheme.colors.primary,
    backgroundColor: OwnerTheme.colors.primaryLight,
  },
  propertyIconWrap: {
    width: 36,
    height: 36,
    borderRadius: OwnerTheme.radius.sm,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  propertyIconWrapSelected: {
    backgroundColor: '#FFFFFF',
  },
  propertyInfo: {
    flex: 1,
    minWidth: 0,
  },
  propertyName: {
    fontSize: 14,
    fontWeight: '700',
    color: OwnerTheme.colors.textPrimary,
  },
  propertyNameSelected: {
    color: OwnerTheme.colors.primary,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 6,
    rowGap: 4,
    marginTop: 3,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontSize: 11,
    fontWeight: '600',
    color: OwnerTheme.colors.textSecondary,
  },
  metaDot: {
    fontSize: 11,
    color: OwnerTheme.colors.textMuted,
  },
  upiBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  upiBadgeActive: {
    backgroundColor: '#DCFCE7',
  },
  upiBadgeMissing: {
    backgroundColor: '#FEF3C7',
  },
  upiBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  upiBadgeTextActive: {
    color: '#166534',
  },
  upiBadgeTextMissing: {
    color: '#92400E',
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  propertyAddress: {
    fontSize: 12,
    color: OwnerTheme.colors.textSecondary,
    flex: 1,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  deleteBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: OwnerTheme.colors.primary,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: OwnerTheme.radius.full,
  },
  editPillActive: {
    backgroundColor: OwnerTheme.colors.primary,
    borderColor: OwnerTheme.colors.primary,
  },
  editPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: OwnerTheme.colors.primary,
  },
  editPillTextActive: {
    color: '#FFFFFF',
  },
  cardPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: OwnerTheme.colors.successLight,
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: OwnerTheme.radius.md,
    padding: 12,
  },
  successBannerText: {
    fontSize: 13,
    color: OwnerTheme.colors.success,
    fontWeight: '600',
    flex: 1,
  },
  addBtn: {
    marginTop: 12,
  },
  bottomSpacer: {
    height: 32,
  },
});
