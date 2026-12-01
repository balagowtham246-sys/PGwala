import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AlertCircle, X } from 'lucide-react-native';

import { OwnerTheme } from '@/constants/theme';

export interface ResidentValidationBannerProps {
  message: string;
  onDismiss: () => void;
}

export function ResidentValidationBanner({
  message,
  onDismiss,
}: ResidentValidationBannerProps) {
  return (
    <View style={styles.validationErrorBanner}>
      <AlertCircle
        size={18}
        color={OwnerTheme.colors.danger}
        style={styles.icon}
      />
      <View style={styles.textWrap}>
        <Text style={styles.validationErrorText}>{message}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss error"
        hitSlop={8}
        onPress={onDismiss}
        style={styles.dismissErrorBtn}>
        <X size={14} color={OwnerTheme.colors.danger} />
        <Text style={styles.dismissErrorText}>Dismiss</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  validationErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: OwnerTheme.colors.dangerLight,
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: OwnerTheme.radius.md,
    padding: 12,
    marginVertical: 8,
  },
  icon: {
    marginRight: 8,
    marginTop: 1,
  },
  textWrap: {
    flex: 1,
  },
  validationErrorText: {
    fontSize: 13,
    color: OwnerTheme.colors.danger,
    fontWeight: '500',
  },
  dismissErrorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 8,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: OwnerTheme.radius.sm,
    backgroundColor: '#FFFFFF',
  },
  dismissErrorText: {
    fontSize: 12,
    fontWeight: '600',
    color: OwnerTheme.colors.danger,
  },
});
