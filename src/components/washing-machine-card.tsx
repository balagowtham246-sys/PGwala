import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Disc3 } from 'lucide-react-native';

import { CompactWashingMachineCard } from '@/components/washing-machine/CompactWashingMachineCard';
import { MachineBookingModal } from '@/components/washing-machine/MachineBookingModal';
import { MachineSlotRow } from '@/components/washing-machine/MachineSlotRow';
import { OwnerTheme } from '@/constants/theme';
import { useWashingMachineController } from '@/hooks/use-washing-machine-controller';
import type {
  WashingMachineStatusData,
  WashingMachineUnitData,
} from '@/services/washing-machine.service';

export type { WashingMachineStatusData, WashingMachineUnitData };

interface WashingMachineCardProps {
  propertyId: string | null;
  userRole: 'owner' | 'student';
  currentResidentId?: string | null;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function WashingMachineCard({
  propertyId,
  userRole,
  currentResidentId,
  compact = false,
  style,
}: WashingMachineCardProps) {
  const [popupVisible, setPopupVisible] = useState(false);

  const ctrl = useWashingMachineController({
    propertyId,
    userRole,
    currentResidentId,
  });

  if (!propertyId) {
    return null;
  }

  const modalElement = (
    <MachineBookingModal
      visible={popupVisible}
      loading={ctrl.loading}
      activeMachines={ctrl.activeMachines}
      freeCount={ctrl.freeMachines.length}
      inUseCount={ctrl.inUseMachines.length}
      userRole={userRole}
      currentResidentId={currentResidentId}
      residentEnabled={ctrl.residentEnabled}
      hasActiveSession={Boolean(ctrl.myOccupiedMachine)}
      requestStatus={ctrl.requestStatus}
      requestingAccess={ctrl.requestingAccess}
      actionLoading={ctrl.actionLoading}
      actionUnitId={ctrl.actionUnitId}
      nowMs={ctrl.nowMs}
      notifyMap={ctrl.notifyMap}
      inQueue={ctrl.inQueue}
      queueActionLoading={ctrl.queueActionLoading}
      earliestWaitLabel={ctrl.earliestWaitLabel}
      onClose={() => setPopupVisible(false)}
      onRequestAccess={ctrl.handleRequestAccess}
      onStartUsing={ctrl.handleStartUsing}
      onMarkFree={ctrl.handleMarkFree}
      onToggleNotify={ctrl.handleToggleNotify}
      onJoinQueue={() => void ctrl.handleJoinQueue()}
      onLeaveQueue={() => void ctrl.handleLeaveQueue()}
    />
  );

  if (compact) {
    return (
      <CompactWashingMachineCard
        loading={ctrl.loading}
        isUserWashing={ctrl.isUserWashing}
        residentEnabled={ctrl.residentEnabled}
        requestStatus={ctrl.requestStatus}
        hasFree={ctrl.hasFree}
        freeCount={ctrl.freeMachines.length}
        activeCount={ctrl.activeMachines.length}
        myOccupiedMachine={ctrl.myOccupiedMachine}
        inQueue={ctrl.inQueue}
        queueEligible={ctrl.queueEligible}
        queueActionLoading={ctrl.queueActionLoading}
        style={style}
        onOpenPopup={() => setPopupVisible(true)}
        onJoinQueue={() => void ctrl.handleJoinQueue()}
        modalElement={modalElement}
      />
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View
            style={[
              styles.iconWrap,
              !ctrl.residentEnabled
                ? styles.iconWrapDisabled
                : ctrl.freeMachines.length > 0
                  ? styles.iconWrapFree
                  : styles.iconWrapInUse,
            ]}>
            <Disc3 size={20} color={OwnerTheme.colors.primary} />
          </View>
          <View>
            <View style={styles.titleRow}>
              <Text style={styles.cardTitle}>Washing Machines</Text>
              {ctrl.isSubscribed && <View style={styles.liveDot} />}
            </View>
            <Text style={styles.cardSubtitle}>
              {ctrl.loading
                ? 'Checking live availability...'
                : !ctrl.residentEnabled
                  ? 'Access requires owner enablement'
                  : `${ctrl.activeMachines.length} units installed • ${ctrl.freeMachines.length} free`}
            </Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open washing machines modal"
          style={styles.fullModeModalTrigger}
          onPress={() => setPopupVisible(true)}>
          <Text style={styles.fullModeModalTriggerText}>View All Units ›</Text>
        </Pressable>
      </View>

      {userRole === 'student' && !ctrl.residentEnabled && !ctrl.loading && (
        <View style={styles.notEnabledNotice}>
          <Text style={styles.notEnabledTitle}>
            Washing Machine Access Disabled
          </Text>
          <Text style={styles.notEnabledSub}>
            Only residents authorized by the PG owner can use the washing
            machines (fee: ₹500/month added to rent).
          </Text>

          {ctrl.requestStatus === 'pending' ? (
            <View style={styles.pendingCard}>
              <Text style={styles.pendingText}>
                ⏳ Your access request is currently pending owner approval in
                billing.
              </Text>
            </View>
          ) : (
            <Pressable
              style={({ pressed }) => [
                styles.requestAccessBtn,
                pressed && styles.btnPressed,
                ctrl.requestingAccess && styles.btnDisabled,
              ]}
              disabled={ctrl.requestingAccess}
              onPress={ctrl.handleRequestAccess}>
              {ctrl.requestingAccess ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.requestAccessBtnText}>
                  Request Access from Owner
                </Text>
              )}
            </Pressable>
          )}
        </View>
      )}

      {ctrl.loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="small" color="#0284C7" />
          <Text style={styles.loadingText}>Fetching status...</Text>
        </View>
      ) : ctrl.errorMessage && ctrl.machines.length === 0 ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{ctrl.errorMessage}</Text>
          <Pressable
            style={styles.retryBtn}
            onPress={() => void ctrl.fetchStatus(true)}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.contentBox}>
          {ctrl.activeMachines.map((m) => (
            <MachineSlotRow
              key={m.id}
              unit={m}
              variant="full"
              userRole={userRole}
              currentResidentId={currentResidentId}
              residentEnabled={ctrl.residentEnabled}
              hasActiveSession={Boolean(ctrl.myOccupiedMachine)}
              actionLoading={ctrl.actionLoading}
              actionUnitId={ctrl.actionUnitId}
              nowMs={ctrl.nowMs}
              isNotified={Boolean(ctrl.notifyMap[m.id])}
              onStartUsing={ctrl.handleStartUsing}
              onMarkFree={ctrl.handleMarkFree}
              onToggleNotify={ctrl.handleToggleNotify}
              onRequestAccess={ctrl.handleRequestAccess}
            />
          ))}
        </View>
      )}

      {modalElement}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    marginVertical: 6,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconWrapFree: { backgroundColor: '#DCFCE7' },
  iconWrapInUse: { backgroundColor: '#FEF3C7' },
  iconWrapDisabled: { backgroundColor: '#F1F5F9' },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#16A34A',
  },
  cardSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  fullModeModalTrigger: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    backgroundColor: '#F0F9FF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  fullModeModalTriggerText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0284C7',
  },
  notEnabledNotice: {
    backgroundColor: '#FFFBEB',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: 12,
  },
  notEnabledTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
    marginBottom: 4,
  },
  notEnabledSub: {
    fontSize: 11,
    color: '#78350F',
    lineHeight: 16,
    marginBottom: 8,
  },
  requestAccessBtn: {
    backgroundColor: '#D97706',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  requestAccessBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  pendingCard: {
    backgroundColor: '#FEF3C7',
    padding: 8,
    borderRadius: 6,
  },
  pendingText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#B45309',
  },
  contentBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 8,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    gap: 8,
  },
  loadingBox: {
    paddingVertical: 16,
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 6,
  },
  errorBox: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  errorText: {
    fontSize: 12,
    color: '#DC2626',
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: '#0284C7',
    borderRadius: 6,
  },
  retryBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  btnPressed: { opacity: 0.8 },
  btnDisabled: { opacity: 0.5 },
});
