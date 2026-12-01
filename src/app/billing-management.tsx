import { Href, router, useLocalSearchParams } from 'expo-router';
import { Edit3, Plus, Share2, Zap } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  BillingBulkRemindBar,
  BillingResidentFilterBanner,
  BillingUpiPromptBanner,
} from '@/components/billing/BillingListHeaderBanners';
import { BillingSummaryHeader } from '@/components/billing/BillingSummaryHeader';
import { BulkReminderModal } from '@/components/billing/BulkReminderModal';
import { ChargeFormModal } from '@/components/billing/ChargeFormModal';
import { ExpensesSection } from '@/components/billing/ExpensesSection';
import {
  PartialPaymentModal,
  PartialPaymentTarget,
} from '@/components/billing/PartialPaymentModal';
import { PaymentReportReviewModal } from '@/components/billing/PaymentReportReviewModal';
import { ResidentLedgerCard } from '@/components/billing/ResidentLedgerCard';
import {
  ReverseBillModal,
  ReverseBillTarget,
} from '@/components/billing/ReverseBillModal';
import { RoleBottomNav } from '@/components/ui/bottom-nav';
import { FloatingActionPill } from '@/components/ui/floating-action-pill';
import { BillingSkeleton, EmptyState, OwnerHeader } from '@/components/ui/owner';
import { OwnerTheme } from '@/constants/theme';
import { useAuth } from '@/context/auth-context';
import { useProperty } from '@/context/property-context';
import { useToast } from '@/context/toast-context';
import { useBillingActions } from '@/hooks/use-billing-actions';
import {
  ActiveBillingRow,
  useBillingDerivedData,
} from '@/hooks/use-billing-derived-data';
import { useBillingReminders } from '@/hooks/use-billing-reminders';
import {
  useAddPropertyExpenseMutation,
  useDeletePropertyExpenseMutation,
  usePropertyExpensesQuery,
} from '@/hooks/use-expenses';
import { useOwnerBillingQuery } from '@/hooks/use-owner-billing';
import {
  consumePendingBillingMode,
  subscribeBillingModeRequests,
} from '@/lib/billing-nav';
import { formatPaiseToRupees } from '@/lib/billing-utils';
import { isValidUpiId } from '@/lib/upi';
import {
  BillingFilterTab,
  BillingMode,
  PaymentMethod,
  ResidentRentBillItem,
  resolvePaymentProofUrl,
  ReviewPaymentItem,
} from '@/services/billing.service';

const BILLING_PAGE_SIZE = 30;

export default function SimplifiedBillingManagementScreen() {
  const { user } = useAuth();
  const { selectedProperty, selectedPropertyId } = useProperty();
  const { showToast } = useToast();
  const params = useLocalSearchParams<{
    residentId?: string | string[];
    mode?: string | string[];
  }>();
  const rawParamMode = Array.isArray(params.mode) ? params.mode[0] : params.mode;
  const paramMode: BillingMode | null =
    rawParamMode === 'RENT' ||
    rawParamMode === 'EB' ||
    rawParamMode === 'COMBINED' ||
    rawParamMode === 'EXPENSES'
      ? rawParamMode
      : null;
  const rawParamResidentId = Array.isArray(params.residentId)
    ? params.residentId[0]
    : params.residentId;
  const paramResidentId = rawParamResidentId?.trim() || null;

  const userId = user?.id;
  const activeSelectedPropertyId = selectedPropertyId;
  const activeSelectedPropertyName = selectedProperty?.name;

  const [clearedResidentId, setClearedResidentId] = useState<string | null>(null);
  useEffect(() => {
    if (paramResidentId) return;
    const timer = setTimeout(() => setClearedResidentId(null), 0);
    return () => clearTimeout(timer);
  }, [paramResidentId]);

  const activeResidentFilterId =
    paramResidentId && paramResidentId !== clearedResidentId
      ? paramResidentId
      : null;

  const handleClearResidentFilter = useCallback(() => {
    setClearedResidentId(paramResidentId);
    try {
      router.setParams({ residentId: undefined });
    } catch {
      // Non-fatal in pager context
    }
  }, [paramResidentId]);

  const handleOpenResidentProfile = useCallback((residentId: string) => {
    router.push({
      pathname: '/resident-profile',
      params: { id: residentId },
    } as Href);
  }, []);

  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [billingMode, setBillingMode] = useState<BillingMode>(
    () => paramMode ?? consumePendingBillingMode() ?? 'RENT'
  );
  useEffect(() => {
    return subscribeBillingModeRequests((nextMode) => {
      consumePendingBillingMode();
      setBillingMode(nextMode);
    });
  }, []);

  const [selectedDate, setSelectedDate] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  // Modal & UI State
  const [generateRentModalVisible, setGenerateRentModalVisible] = useState(false);
  const [rentInputRupees, setRentInputRupees] = useState('6000');
  const [onlyFillMissingRent, setOnlyFillMissingRent] = useState(true);
  const [editRentModalVisible, setEditRentModalVisible] = useState(false);
  const [selectedResidentForEdit, setSelectedResidentForEdit] =
    useState<ResidentRentBillItem | null>(null);
  const [editRentInputRupees, setEditRentInputRupees] = useState('8000');
  const [splitEbModalVisible, setSplitEbModalVisible] = useState(false);
  const [expenseModalVisible, setExpenseModalVisible] = useState(false);
  const [selectedRoomForEbState, setSelectedRoomForEb] = useState<string>('');
  const [ebTotalRupeesInput, setEbTotalRupeesInput] = useState('');
  const [filterTab, setFilterTab] = useState<BillingFilterTab>('ALL');
  const [showBillsGeneratedBanner, setShowBillsGeneratedBanner] = useState(false);
  const [dismissedUpiBannerPropertyId, setDismissedUpiBannerPropertyId] =
    useState<string | null>(null);
  const [bulkReminderModalVisible, setBulkReminderModalVisible] = useState(false);
  const [sentReminderIds, setSentReminderIds] = useState<string[]>([]);
  const [selectedReviewItem, setSelectedReviewItem] =
    useState<ReviewPaymentItem | null>(null);
  const [reviewModalVisible, setReviewModalVisible] = useState(false);
  const [reviewSignedUrl, setReviewSignedUrl] = useState<string | null>(null);
  const [loadingReviewUrl, setLoadingReviewUrl] = useState(false);
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [partialPaymentTarget, setPartialPaymentTarget] =
    useState<PartialPaymentTarget | null>(null);
  const [reverseBillTarget, setReverseBillTarget] =
    useState<ReverseBillTarget | null>(null);
  const [visibleCount, setVisibleCount] = useState(BILLING_PAGE_SIZE);

  const mountedRef = useRef(true);
  const lastErrorAtRef = useRef(0);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!showBillsGeneratedBanner) return;
    const timer = setTimeout(() => setShowBillsGeneratedBanner(false), 4000);
    return () => clearTimeout(timer);
  }, [showBillsGeneratedBanner]);

  useEffect(() => {
    const timer = setTimeout(() => setVisibleCount(BILLING_PAGE_SIZE), 0);
    return () => clearTimeout(timer);
  }, [billingMode, filterTab, selectedDate, activeResidentFilterId]);

  const monthLabel = selectedDate.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
  const monthIsoStart = `${selectedDate.getFullYear()}-${String(
    selectedDate.getMonth() + 1
  ).padStart(2, '0')}-01`;
  const nextMonthDate = new Date(
    selectedDate.getFullYear(),
    selectedDate.getMonth() + 1,
    0
  );
  const monthIsoEnd = `${nextMonthDate.getFullYear()}-${String(
    nextMonthDate.getMonth() + 1
  ).padStart(2, '0')}-${String(nextMonthDate.getDate()).padStart(2, '0')}`;
  const dueIsoDate = `${selectedDate.getFullYear()}-${String(
    selectedDate.getMonth() + 1
  ).padStart(2, '0')}-05`;

  const handlePrevMonth = () => {
    setShowBillsGeneratedBanner(false);
    setSelectedDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };
  const handleNextMonth = () => {
    setShowBillsGeneratedBanner(false);
    setSelectedDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  const billingQuery = useOwnerBillingQuery({
    userId: userId ?? '',
    selectedPropertyId: activeSelectedPropertyId,
    selectedPropertyName: activeSelectedPropertyName,
    monthIsoStart,
  });

  const snapshot = billingQuery.data;
  const loading = billingQuery.isPending && !snapshot;
  const propertyId = snapshot?.propertyId ?? activeSelectedPropertyId ?? null;
  const propertyName =
    snapshot?.propertyName ?? activeSelectedPropertyName ?? 'My PG';

  const expensesQuery = usePropertyExpensesQuery({
    propertyId,
    monthIsoStart,
    monthIsoEnd,
    enabled: billingMode === 'EXPENSES',
  });
  const addExpenseMutation = useAddPropertyExpenseMutation();
  const deleteExpenseMutation = useDeletePropertyExpenseMutation();

  const rentBills = useMemo(() => snapshot?.rentBills ?? [], [snapshot?.rentBills]);
  const ebBills = useMemo(() => snapshot?.ebBills ?? [], [snapshot?.ebBills]);
  const allResidents = useMemo(
    () => snapshot?.allResidents ?? [],
    [snapshot?.allResidents]
  );
  const availableRooms = useMemo(
    () => snapshot?.availableRooms ?? [],
    [snapshot?.availableRooms]
  );
  const selectedRoomForEb =
    selectedRoomForEbState && availableRooms.includes(selectedRoomForEbState)
      ? selectedRoomForEbState
      : (availableRooms[0] ?? '');

  useEffect(() => {
    if (
      billingQuery.isError &&
      billingQuery.errorUpdatedAt > lastErrorAtRef.current &&
      (!snapshot || manualRefreshing)
    ) {
      lastErrorAtRef.current = billingQuery.errorUpdatedAt;
      Alert.alert('Load Error', billingQuery.error.message);
    }
  }, [
    billingQuery.isError,
    billingQuery.error,
    billingQuery.errorUpdatedAt,
    snapshot,
    manualRefreshing,
  ]);

  const derived = useBillingDerivedData({
    rentBills,
    ebBills,
    allResidents,
    billingMode,
    filterTab,
    activeResidentFilterId,
    loading,
  });

  const actions = useBillingActions({
    propertyId,
    monthLabel,
    monthIsoStart,
    monthIsoEnd,
    dueIsoDate,
    allResidents,
    missingRentResidents: derived.missingRentResidents,
    unpaidExistingRentCount: derived.unpaidExistingRentCount,
    showToast,
  });

  const {
    handleSendReminder,
    handleCopyAllReminders,
    handleExportMonthlyReport,
  } = useBillingReminders({
    propertyName,
    monthLabel,
    rentBills,
    unpaidReminderTargets: derived.unpaidReminderTargets,
    duplicatePhoneResidentIds: derived.duplicatePhoneResidentIds,
    showToast,
  });

  const handleRefresh = async () => {
    setManualRefreshing(true);
    try {
      await billingQuery.refetch();
    } finally {
      setManualRefreshing(false);
    }
  };

  const openReviewModal = useCallback(async (item: ReviewPaymentItem) => {
    setSelectedReviewItem(item);
    setReviewSignedUrl(null);
    setShowRejectForm(false);
    setRejectionReason('');
    setReviewModalVisible(true);
    if (item.report?.screenshot_url) {
      setLoadingReviewUrl(true);
      try {
        const signed = await resolvePaymentProofUrl(item.report.screenshot_url);
        if (mountedRef.current) setReviewSignedUrl(signed);
      } finally {
        if (mountedRef.current) setLoadingReviewUrl(false);
      }
    }
  }, []);

  const handleOpenGenerateRent = () => {
    setRentInputRupees(derived.defaultRentRupees);
    setOnlyFillMissingRent(derived.missingRentResidents.length > 0);
    setGenerateRentModalVisible(true);
  };

  const handleOpenEditRent = useCallback((res: ResidentRentBillItem) => {
    setSelectedResidentForEdit(res);
    setEditRentInputRupees((res.rent_paise / 100).toString());
    setEditRentModalVisible(true);
  }, []);

  const handleConfirmPayment = useCallback(
    async (
      chargeId: string,
      reportId?: string | null,
      method: PaymentMethod = 'upi'
    ) => {
      const ok = await actions.submitConfirmPayment(chargeId, reportId, method);
      if (ok) {
        setReviewModalVisible(false);
        setSelectedReviewItem(null);
      }
    },
    [actions]
  );

  const showMissingUpiBanner =
    Boolean(selectedProperty) &&
    !isValidUpiId(selectedProperty?.upi_id) &&
    dismissedUpiBannerPropertyId !== selectedProperty?.id;

  const pagedBillingRows = useMemo(
    () => derived.activeBillingRows.slice(0, visibleCount),
    [derived.activeBillingRows, visibleCount]
  );
  const hasMoreBillingRows = pagedBillingRows.length < derived.activeBillingRows.length;

  const billingKeyExtractor = useCallback(
    (row: ActiveBillingRow) => `${row.mode}:${row.item.resident_id}`,
    []
  );

  const renderBillingItem = useCallback(
    ({ item: row }: { item: ActiveBillingRow }) => {
      if (row.mode === 'RENT') {
        return (
          <ResidentLedgerCard
            mode="RENT"
            item={row.item}
            monthLabel={monthLabel}
            isDuplicatePhone={derived.duplicatePhoneResidentIds.has(
              row.item.resident_id
            )}
            onOpenProfile={handleOpenResidentProfile}
            onEditRent={handleOpenEditRent}
            onToggleWashingMachine={(item) =>
              void actions.handleToggleWashingMachine(item)
            }
            onReviewProof={(item) => void openReviewModal(item)}
            onConfirmCashPayment={(chargeId) =>
              void handleConfirmPayment(chargeId, null, 'cash')
            }
            onOpenPartialPayment={setPartialPaymentTarget}
            onOpenReverseBill={setReverseBillTarget}
            onSendReminder={(name, phone, amount, label, due) =>
              void handleSendReminder(name, phone, amount, label, due)
            }
          />
        );
      }
      if (row.mode === 'EB') {
        return (
          <ResidentLedgerCard
            mode="EB"
            item={row.item}
            monthLabel={monthLabel}
            isDuplicatePhone={derived.duplicatePhoneResidentIds.has(
              row.item.resident_id
            )}
            onOpenProfile={handleOpenResidentProfile}
            onReviewProof={(item) => void openReviewModal(item)}
            onConfirmCashPayment={(chargeId) =>
              void handleConfirmPayment(chargeId, null, 'cash')
            }
            onOpenPartialPayment={setPartialPaymentTarget}
            onOpenReverseBill={setReverseBillTarget}
            onSendReminder={(name, phone, amount, label, due) =>
              void handleSendReminder(name, phone, amount, label, due)
            }
          />
        );
      }
      const rentMatch = derived.rentByResidentId.get(row.item.resident_id);
      const ebMatch = derived.ebByResidentId.get(row.item.resident_id);
      const unpaidChargeIds: string[] = [];
      if (rentMatch?.charge_id && rentMatch.status === 'unpaid') {
        unpaidChargeIds.push(rentMatch.charge_id);
      }
      if (ebMatch?.charge_id && ebMatch.status === 'unpaid') {
        unpaidChargeIds.push(ebMatch.charge_id);
      }
      return (
        <ResidentLedgerCard
          mode="COMBINED"
          item={row.item}
          isDuplicatePhone={derived.duplicatePhoneResidentIds.has(
            row.item.resident_id
          )}
          unpaidChargeIds={unpaidChargeIds}
          onOpenProfile={handleOpenResidentProfile}
          onConfirmCashPayment={(chargeIds) =>
            void actions.handleConfirmCombinedCashPayment(chargeIds)
          }
          onSendReminder={(name, phone, amount, label, due) =>
            void handleSendReminder(name, phone, amount, label, due)
          }
        />
      );
    },
    [
      monthLabel,
      derived.duplicatePhoneResidentIds,
      derived.rentByResidentId,
      derived.ebByResidentId,
      handleOpenResidentProfile,
      handleOpenEditRent,
      actions,
      openReviewModal,
      handleConfirmPayment,
      handleSendReminder,
    ]
  );

  const renderBillingHeader = () => (
    <>
      {showMissingUpiBanner && selectedProperty && (
        <BillingUpiPromptBanner
          onSetupUpi={() => router.push('/owner-properties')}
          onDismiss={() => setDismissedUpiBannerPropertyId(selectedProperty.id)}
        />
      )}

      <BillingSummaryHeader
        billingMode={billingMode}
        onSelectBillingMode={setBillingMode}
        monthLabel={monthLabel}
        onPrevMonth={handlePrevMonth}
        onNextMonth={handleNextMonth}
        totalBilledPaise={derived.currentTotalBilled}
        totalCollectedPaise={derived.currentTotalCollected}
        unpaidAmountPaise={derived.currentUnpaidAmount}
        totalCount={derived.currentTotalCount}
        paidCount={derived.currentPaidCount}
        unpaidCount={derived.currentUnpaidCount}
        reviewCount={derived.currentReviewCount}
        rentUngeneratedCount={derived.rentUngeneratedCount}
        filterTab={filterTab}
        onSelectFilterTab={setFilterTab}
        onOpenGenerateRent={handleOpenGenerateRent}
        showGeneratedBanner={showBillsGeneratedBanner}
        onDismissGeneratedBanner={() => setShowBillsGeneratedBanner(false)}
      />

      {activeResidentFilterId && (
        <BillingResidentFilterBanner
          residentName={derived.filteredResidentName}
          onClear={handleClearResidentFilter}
        />
      )}

      {!loading &&
        billingMode !== 'EXPENSES' &&
        derived.unpaidReminderTargets.length > 0 &&
        (filterTab === 'ALL' || filterTab === 'UNPAID') && (
          <BillingBulkRemindBar
            targetCount={derived.unpaidReminderTargets.length}
            contactIssueCount={derived.bulkContactIssueCount}
            onOpen={() => {
              setSentReminderIds([]);
              setBulkReminderModalVisible(true);
            }}
          />
        )}
    </>
  );

  const renderBillingEmpty = () => {
    if (billingMode === 'EXPENSES') {
      return (
        <ExpensesSection
          monthLabel={monthLabel}
          totalCollectedPaise={
            derived.rentTotalCollectedPaise + derived.ebTotalCollectedPaise
          }
          expenses={expensesQuery.data ?? []}
          loading={expensesQuery.isPending && !expensesQuery.data}
          saving={addExpenseMutation.isPending}
          addModalVisible={expenseModalVisible}
          onOpenAddModal={() => setExpenseModalVisible(true)}
          onCloseAddModal={() => setExpenseModalVisible(false)}
          onAddExpense={async ({ category, amountPaise, notes }) => {
            if (!propertyId) return;
            const todayIso = new Date().toISOString().slice(0, 10);
            const expenseDate =
              todayIso >= monthIsoStart && todayIso <= monthIsoEnd
                ? todayIso
                : monthIsoStart;
            try {
              await addExpenseMutation.mutateAsync({
                propertyId,
                category,
                amountPaise,
                expenseDate,
                notes,
                createdBy: userId ?? null,
              });
              showToast(`Saved ${formatPaiseToRupees(amountPaise)} expense`);
            } catch (err) {
              Alert.alert(
                'Save Failed',
                err instanceof Error ? err.message : 'Could not save expense.'
              );
            }
          }}
          onDeleteExpense={(expenseId) => {
            void deleteExpenseMutation
              .mutateAsync(expenseId)
              .then(() => showToast('Expense deleted'))
              .catch((err) =>
                Alert.alert(
                  'Delete Failed',
                  err instanceof Error ? err.message : 'Could not delete expense.'
                )
              );
          }}
        />
      );
    }
    if (loading) return <BillingSkeleton />;
    if (billingMode === 'RENT') {
      return (
        <EmptyState
          title="No bills in this filter"
          description={
            filterTab === 'REVIEW'
              ? 'No rent payment proofs pending review.'
              : filterTab === 'UNPAID'
                ? 'All residents have paid their rent for this month!'
                : 'No resident rent records found for this period.'
          }
          actionLabel={activeResidentFilterId ? 'Show all' : undefined}
          onAction={activeResidentFilterId ? handleClearResidentFilter : undefined}
        />
      );
    }
    if (billingMode === 'EB') {
      return (
        <EmptyState
          title="No electricity bills"
          description={
            filterTab === 'ALL'
              ? 'No electricity bills split for this month yet. Tap "Split Room EB" above to allocate meter bills.'
              : 'No matching electricity bill records found.'
          }
          actionLabel={activeResidentFilterId ? 'Show all' : undefined}
          onAction={activeResidentFilterId ? handleClearResidentFilter : undefined}
        />
      );
    }
    return (
      <EmptyState
        title="No combined bills"
        description="No matching resident billing records found for this filter."
        actionLabel={activeResidentFilterId ? 'Show all' : undefined}
        onAction={activeResidentFilterId ? handleClearResidentFilter : undefined}
      />
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <OwnerHeader
        title="Billing"
        subtitle={propertyName}
        showBack
        rightAction={
          rentBills.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Export monthly rent report"
              style={({ pressed }) => [
                styles.headerActionBtn,
                pressed && styles.cardPressed,
              ]}
              onPress={handleExportMonthlyReport}>
              <Share2 size={14} color={OwnerTheme.colors.primary} />
              <Text style={styles.headerActionBtnText}>Export</Text>
            </Pressable>
          ) : undefined
        }
      />

      <FlatList
        data={pagedBillingRows}
        keyExtractor={billingKeyExtractor}
        renderItem={renderBillingItem}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        ListHeaderComponent={renderBillingHeader}
        ListEmptyComponent={renderBillingEmpty}
        ListFooterComponent={
          hasMoreBillingRows ? (
            <View style={{ paddingVertical: 16, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={OwnerTheme.colors.primary} />
            </View>
          ) : (
            <View style={{ height: 40 }} />
          )
        }
        onEndReached={() => {
          if (hasMoreBillingRows) {
            setVisibleCount((prev) => prev + BILLING_PAGE_SIZE);
          }
        }}
        onEndReachedThreshold={0.4}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        refreshControl={
          <RefreshControl
            refreshing={manualRefreshing}
            onRefresh={handleRefresh}
            colors={[OwnerTheme.colors.primary]}
          />
        }
      />

      <PartialPaymentModal
        target={partialPaymentTarget}
        submitting={actions.recordingPartial}
        onClose={() => setPartialPaymentTarget(null)}
        onConfirm={async (payload) => {
          const ok = await actions.submitPartialPayment(payload);
          if (ok) setPartialPaymentTarget(null);
        }}
      />

      <ReverseBillModal
        key={
          reverseBillTarget
            ? `${reverseBillTarget.chargeId}:${reverseBillTarget.mode}`
            : 'reverse-closed'
        }
        visible={Boolean(reverseBillTarget)}
        target={reverseBillTarget}
        submitting={actions.reversingOrCancelling}
        onClose={() => setReverseBillTarget(null)}
        onConfirm={async (target, reason) => {
          const ok = await actions.submitReverseOrCancelBill(target, reason);
          if (ok) setReverseBillTarget(null);
        }}
      />

      <ChargeFormModal
        mode="generate-rent"
        visible={generateRentModalVisible}
        monthLabel={monthLabel}
        rentInputRupees={rentInputRupees}
        onChangeRentInputRupees={setRentInputRupees}
        onlyFillMissingRent={onlyFillMissingRent}
        onToggleOnlyFillMissingRent={setOnlyFillMissingRent}
        missingRentCount={derived.missingRentResidents.length}
        unpaidExistingCount={derived.unpaidExistingRentCount}
        submitting={actions.generatingRent || actions.updatingRent}
        onClose={() => setGenerateRentModalVisible(false)}
        onConfirm={async () => {
          const ok = await actions.submitGenerateRent({
            rentInputRupees,
            onlyFillMissingRent,
          });
          if (ok) {
            setGenerateRentModalVisible(false);
            if (mountedRef.current) setShowBillsGeneratedBanner(true);
          }
        }}
      />

      <ChargeFormModal
        mode="edit-rent"
        visible={editRentModalVisible}
        monthLabel={monthLabel}
        resident={selectedResidentForEdit}
        rentInputRupees={editRentInputRupees}
        onChangeRentInputRupees={setEditRentInputRupees}
        submitting={actions.updatingRent}
        onClose={() => setEditRentModalVisible(false)}
        onConfirm={async () => {
          if (!selectedResidentForEdit) return;
          const target = selectedResidentForEdit;
          setEditRentModalVisible(false);
          setSelectedResidentForEdit(null);
          await actions.submitEditRent({ resident: target, editRentInputRupees });
        }}
      />

      <ChargeFormModal
        mode="split-eb"
        visible={splitEbModalVisible}
        monthLabel={monthLabel}
        availableRooms={availableRooms}
        existingEbRooms={derived.existingEbRooms}
        selectedRoom={selectedRoomForEb}
        onSelectRoom={setSelectedRoomForEb}
        ebTotalRupeesInput={ebTotalRupeesInput}
        onChangeEbTotalRupeesInput={setEbTotalRupeesInput}
        allResidents={allResidents}
        submitting={actions.generatingEb}
        onClose={() => setSplitEbModalVisible(false)}
        onConfirm={async () => {
          const ok = await actions.submitSplitEb({
            selectedRoom: selectedRoomForEb,
            ebTotalRupeesInput,
          });
          if (ok) {
            setSplitEbModalVisible(false);
            setEbTotalRupeesInput('');
          }
        }}
      />

      <PaymentReportReviewModal
        visible={reviewModalVisible}
        item={selectedReviewItem}
        signedUrl={reviewSignedUrl}
        loadingSignedUrl={loadingReviewUrl}
        showRejectForm={showRejectForm}
        rejectionReason={rejectionReason}
        confirmingPayment={actions.confirmingPayment}
        rejectingPayment={actions.rejectingPayment}
        onClose={() => {
          setReviewModalVisible(false);
          setShowRejectForm(false);
          setRejectionReason('');
        }}
        onToggleRejectForm={setShowRejectForm}
        onChangeRejectionReason={setRejectionReason}
        onConfirmPayment={(chargeId, reportId, method) =>
          void handleConfirmPayment(chargeId, reportId, method)
        }
        onRejectPayment={async () => {
          if (!selectedReviewItem?.report?.id) return;
          const ok = await actions.submitRejectPayment(
            selectedReviewItem.report.id,
            rejectionReason
          );
          if (ok) {
            setReviewModalVisible(false);
            setSelectedReviewItem(null);
            setShowRejectForm(false);
            setRejectionReason('');
          }
        }}
      />

      <BulkReminderModal
        visible={bulkReminderModalVisible}
        monthLabel={monthLabel}
        targets={derived.unpaidReminderTargets}
        duplicatePhoneResidentIds={derived.duplicatePhoneResidentIds}
        sentReminderIds={sentReminderIds}
        bulkContactIssueCount={derived.bulkContactIssueCount}
        onClose={() => setBulkReminderModalVisible(false)}
        onSendOne={(target) => {
          void handleSendReminder(
            target.fullName,
            target.phoneNumber,
            target.amountPaise,
            target.billLabel,
            target.dueDateIso
          ).then((opened) => {
            if (opened && mountedRef.current) {
              setSentReminderIds((prev) =>
                prev.includes(target.residentId)
                  ? prev
                  : [...prev, target.residentId]
              );
            }
          });
        }}
        onCopyAll={() => void handleCopyAllReminders()}
      />

      {billingMode === 'RENT' && (
        <FloatingActionPill
          label="Set Rent"
          icon={Edit3}
          hasBottomNav
          accessibilityLabel="Set Monthly Rent"
          onPress={handleOpenGenerateRent}
        />
      )}
      {billingMode === 'EB' && (
        <FloatingActionPill
          label="Split EB"
          icon={Zap}
          hasBottomNav
          color={OwnerTheme.colors.warning}
          accessibilityLabel="Split EB Bill"
          onPress={() => setSplitEbModalVisible(true)}
        />
      )}
      {billingMode === 'EXPENSES' && (
        <FloatingActionPill
          label="Add Expense"
          icon={Plus}
          hasBottomNav
          accessibilityLabel="Add Expense"
          onPress={() => setExpenseModalVisible(true)}
        />
      )}

      <RoleBottomNav activeTab="bill" roleOverride="owner" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: OwnerTheme.colors.background,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 160,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  headerActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: OwnerTheme.radius.full,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: OwnerTheme.colors.border,
  },
  headerActionBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: OwnerTheme.colors.primary,
  },
  cardPressed: {
    opacity: 0.85,
  },
});
