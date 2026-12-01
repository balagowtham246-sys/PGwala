import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Eye, EyeOff, MessageCircle, Phone } from 'lucide-react-native';

import { StatusBadge, StatusBadgeVariant } from '@/components/ui/owner';
import { formatPaiseToRupees } from '@/lib/billing-utils';
import { triggerSelectionHaptic } from '@/lib/haptics';

export interface ResidentHeroCardProps {
  fullName: string;
  roomBedDisplay: string;
  gateStatusLabel: string;
  gateStatusVariant: StatusBadgeVariant;
  isActive: boolean;
  monthlyRentPaise: number;
  pendingDuesPaise: number;
  hasPhone: boolean;
  showFullPhone: boolean;
  fullFormattedPhone: string;
  maskedPhone: string;
  onTogglePhone: () => void;
  onCall: () => void;
  onWhatsApp: () => void;
}

export function ResidentHeroCard({
  fullName,
  roomBedDisplay,
  gateStatusLabel,
  gateStatusVariant,
  isActive,
  monthlyRentPaise,
  pendingDuesPaise,
  hasPhone,
  showFullPhone,
  fullFormattedPhone,
  maskedPhone,
  onTogglePhone,
  onCall,
  onWhatsApp,
}: ResidentHeroCardProps) {
  return (
    <View style={styles.summaryCard}>
      <View style={styles.summaryTopRow}>
        <View style={styles.nameCol}>
          <Text style={styles.residentName}>{fullName}</Text>
          <Text style={styles.roomBedSub}>{roomBedDisplay}</Text>
        </View>
        <View style={styles.summaryBadgeCol}>
          <StatusBadge label={gateStatusLabel} variant={gateStatusVariant} />
          {!isActive && (
            <StatusBadge label="Checked out" variant="neutral" size="sm" />
          )}
        </View>
      </View>

      {/* Quick Financial Snapshot Pills */}
      <View style={styles.heroFinanceRow}>
        <View style={styles.heroFinancePill}>
          <Text style={styles.heroFinanceLabel}>Monthly Rent</Text>
          <Text style={styles.heroFinanceValue}>
            {formatPaiseToRupees(monthlyRentPaise)}
          </Text>
        </View>
        <View style={styles.heroFinancePill}>
          <Text style={styles.heroFinanceLabel}>Pending Dues</Text>
          <Text
            style={[
              styles.heroFinanceValue,
              pendingDuesPaise > 0
                ? styles.heroFinanceDue
                : styles.heroFinanceSettled,
            ]}>
            {pendingDuesPaise > 0
              ? formatPaiseToRupees(pendingDuesPaise)
              : 'Settled'}
          </Text>
        </View>
      </View>

      {/* Masked Phone Privacy Row */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          showFullPhone ? 'Hide full phone number' : 'Reveal full phone number'
        }
        disabled={!hasPhone}
        onPress={() => {
          triggerSelectionHaptic();
          onTogglePhone();
        }}
        style={({ pressed }) => [
          styles.phoneRow,
          pressed && hasPhone && styles.pressedSoft,
        ]}>
        <View style={styles.phoneLeft}>
          <Phone size={15} color="#94A3B8" />
          <Text style={styles.phoneText}>
            {showFullPhone ? fullFormattedPhone : maskedPhone}
          </Text>
        </View>
        {hasPhone ? (
          <View style={styles.phoneTogglePill}>
            {showFullPhone ? (
              <EyeOff size={13} color="#38BDF8" />
            ) : (
              <Eye size={13} color="#38BDF8" />
            )}
            <Text style={styles.phoneToggleText}>
              {showFullPhone ? 'Hide' : 'Reveal'}
            </Text>
          </View>
        ) : null}
      </Pressable>

      {/* Call & WhatsApp Quick Buttons */}
      <View style={styles.contactButtonsRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Call resident"
          style={({ pressed }) => [
            styles.contactBtn,
            styles.callBtn,
            !hasPhone && styles.contactBtnDisabled,
            pressed && hasPhone && styles.pressedFade,
          ]}
          onPress={onCall}>
          <Phone size={16} color="#38BDF8" />
          <Text style={styles.callBtnText}>Call</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Message resident on WhatsApp"
          style={({ pressed }) => [
            styles.contactBtn,
            styles.whatsappBtn,
            !hasPhone && styles.contactBtnDisabled,
            pressed && hasPhone && styles.pressedFade,
          ]}
          onPress={onWhatsApp}>
          <MessageCircle size={16} color="#34D399" />
          <Text style={styles.whatsappBtnText}>WhatsApp</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  summaryCard: {
    backgroundColor: '#0F172A',
    borderRadius: 18,
    padding: 16,
    gap: 12,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  nameCol: {
    flex: 1,
    minWidth: 0,
  },
  residentName: {
    fontSize: 21,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  roomBedSub: {
    fontSize: 13,
    fontWeight: '600',
    color: '#94A3B8',
    marginTop: 2,
  },
  summaryBadgeCol: {
    alignItems: 'flex-end',
    gap: 6,
  },
  heroFinanceRow: {
    flexDirection: 'row',
    gap: 8,
  },
  heroFinancePill: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  heroFinanceLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
  },
  heroFinanceValue: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 2,
  },
  heroFinanceDue: {
    color: '#FCA5A5',
  },
  heroFinanceSettled: {
    color: '#34D399',
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  phoneLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  phoneText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#F1F5F9',
  },
  phoneTogglePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  phoneToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#38BDF8',
  },
  contactButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  contactBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  callBtn: {
    backgroundColor: 'rgba(56,189,248,0.14)',
    borderColor: 'rgba(56,189,248,0.3)',
  },
  callBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#38BDF8',
  },
  whatsappBtn: {
    backgroundColor: 'rgba(16,185,129,0.14)',
    borderColor: 'rgba(16,185,129,0.32)',
  },
  whatsappBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#34D399',
  },
  contactBtnDisabled: {
    opacity: 0.45,
  },
  pressedFade: {
    opacity: 0.78,
  },
  pressedSoft: {
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
});
