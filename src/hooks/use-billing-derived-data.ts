import { useMemo } from 'react';

import { buildWhatsAppReminderUrl } from '@/lib/billing-utils';
import { findDuplicatePhones } from '@/lib/ux-utils';
import type {
  BillingFilterTab,
  BillingMode,
  CombinedBillItem,
  ResidentEbBillItem,
  ResidentRentBillItem,
  RoomResidentInfo,
} from '@/services/billing.service';

export interface UnpaidReminderTarget {
  residentId: string;
  fullName: string;
  roomNumber: string;
  phoneNumber: string | null;
  amountPaise: number;
  billLabel: string;
  dueDateIso?: string | null;
}

export type ActiveBillingRow =
  | { mode: 'RENT'; item: ResidentRentBillItem }
  | { mode: 'EB'; item: ResidentEbBillItem }
  | { mode: 'COMBINED'; item: CombinedBillItem };

export interface UseBillingDerivedDataParams {
  rentBills: ResidentRentBillItem[];
  ebBills: ResidentEbBillItem[];
  allResidents: RoomResidentInfo[];
  billingMode: BillingMode;
  filterTab: BillingFilterTab;
  activeResidentFilterId: string | null;
  loading: boolean;
}

/**
 * Memoized selector hook for owner billing metrics, filtered lists,
 * combined Rent+EB rows, duplicate phone flags, and bulk reminder targets.
 */
export function useBillingDerivedData({
  rentBills,
  ebBills,
  allResidents,
  billingMode,
  filterTab,
  activeResidentFilterId,
  loading,
}: UseBillingDerivedDataParams) {
  const defaultRentRupees = useMemo(() => {
    const counts = new Map<number, number>();
    for (const r of rentBills) {
      const paise = r.rent_paise > 0 ? r.rent_paise : r.monthly_rent_paise;
      if (paise > 0) {
        counts.set(paise, (counts.get(paise) || 0) + 1);
      }
    }
    let bestPaise = 0;
    let bestCount = 0;
    for (const [paise, count] of counts.entries()) {
      if (count > bestCount) {
        bestPaise = paise;
        bestCount = count;
      }
    }
    return bestPaise > 0 ? String(Math.round(bestPaise / 100)) : '6000';
  }, [rentBills]);

  const missingRentResidents = useMemo(
    () =>
      rentBills.filter(
        (r) =>
          r.status === 'not_generated' ||
          (r.status === 'unpaid' && r.rent_paise <= 0)
      ),
    [rentBills]
  );

  const unpaidExistingRentCount = useMemo(
    () =>
      rentBills.filter((r) => r.status === 'unpaid' && r.rent_paise > 0).length,
    [rentBills]
  );

  const existingEbRooms = useMemo(
    () =>
      Array.from(
        new Set(
          ebBills
            .filter((e) => e.status !== 'not_generated' && e.amount_paise > 0)
            .map((e) => e.room_number)
        )
      ),
    [ebBills]
  );

  const rentMetrics = useMemo(() => {
    let paid = 0;
    let review = 0;
    let unpaid = 0;
    let ungenerated = 0;
    let billedPaise = 0;
    let collectedPaise = 0;

    for (const r of rentBills) {
      if (r.status === 'paid') paid += 1;
      else if (r.status === 'unpaid') unpaid += 1;
      else if (r.status === 'not_generated') ungenerated += 1;
      if (r.has_pending_report && r.status !== 'paid') review += 1;
      if (r.charge_id) billedPaise += r.total_paise;
      collectedPaise += r.paid_paise ?? (r.status === 'paid' ? r.total_paise : 0);
    }

    return {
      rentTotalCount: rentBills.length,
      rentPaidCount: paid,
      rentReviewCount: review,
      rentUnpaidCount: unpaid,
      rentUngeneratedCount: ungenerated,
      rentTotalBilledPaise: billedPaise,
      rentTotalCollectedPaise: collectedPaise,
      rentUnpaidPaise: Math.max(0, billedPaise - collectedPaise),
    };
  }, [rentBills]);

  const filteredRentList = useMemo(
    () =>
      rentBills.filter((r) => {
        if (activeResidentFilterId && r.resident_id !== activeResidentFilterId) {
          return false;
        }
        if (filterTab === 'REVIEW') {
          return r.has_pending_report && r.status !== 'paid';
        }
        if (filterTab === 'UNPAID') {
          return r.status === 'unpaid' || r.status === 'not_generated';
        }
        if (filterTab === 'PAID') return r.status === 'paid';
        return true;
      }),
    [rentBills, activeResidentFilterId, filterTab]
  );

  const ebMetrics = useMemo(() => {
    const billed: ResidentEbBillItem[] = [];
    let paid = 0;
    let review = 0;
    let unpaid = 0;
    let billedPaise = 0;
    let collectedPaise = 0;

    for (const r of ebBills) {
      if (r.charge_id === null) continue;
      billed.push(r);
      if (r.status === 'paid') paid += 1;
      else if (r.status === 'unpaid') unpaid += 1;
      if (r.has_pending_report && r.status !== 'paid') review += 1;
      billedPaise += r.amount_paise;
      collectedPaise += r.paid_paise ?? (r.status === 'paid' ? r.amount_paise : 0);
    }

    return {
      ebBilledResidents: billed,
      ebTotalCount: billed.length,
      ebPaidCount: paid,
      ebReviewCount: review,
      ebUnpaidCount: unpaid,
      ebTotalBilledPaise: billedPaise,
      ebTotalCollectedPaise: collectedPaise,
      ebUnpaidPaise: Math.max(0, billedPaise - collectedPaise),
    };
  }, [ebBills]);

  const filteredEbList = useMemo(
    () =>
      ebMetrics.ebBilledResidents.filter((r) => {
        if (activeResidentFilterId && r.resident_id !== activeResidentFilterId) {
          return false;
        }
        if (filterTab === 'REVIEW') {
          return r.has_pending_report && r.status !== 'paid';
        }
        if (filterTab === 'UNPAID') return r.status === 'unpaid';
        if (filterTab === 'PAID') return r.status === 'paid';
        return true;
      }),
    [ebMetrics.ebBilledResidents, activeResidentFilterId, filterTab]
  );

  const rentByResidentId = useMemo(
    () => new Map(rentBills.map((r) => [r.resident_id, r])),
    [rentBills]
  );

  const ebByResidentId = useMemo(
    () => new Map(ebBills.map((e) => [e.resident_id, e])),
    [ebBills]
  );

  const combinedBills = useMemo<CombinedBillItem[]>(
    () =>
      rentBills.map((rent) => {
        const eb = ebByResidentId.get(rent.resident_id);
        const ebAmount = eb?.charge_id ? eb.amount_paise : 0;
        const rentAmount = rent.charge_id ? rent.total_paise : 0;
        const totalCombined = rentAmount + ebAmount;
        const paidCombined =
          (rent.status === 'paid' ? rentAmount : 0) +
          (eb?.status === 'paid' ? ebAmount : 0);
        const remainingCombined = Math.max(0, totalCombined - paidCombined);
        const hasPending =
          (rent.has_pending_report && rent.status !== 'paid') ||
          Boolean(eb?.has_pending_report && eb?.status !== 'paid');
        const isAllPaid = totalCombined > 0 && remainingCombined === 0;
        const earliestDue = rent.due_date || eb?.due_date || null;
        return {
          resident_id: rent.resident_id,
          full_name: rent.full_name,
          room_number: rent.room_number,
          phone_number: rent.phone_number,
          rent_paise: rent.charge_id ? rent.rent_paise : 0,
          wm_paise: rent.charge_id ? rent.wm_paise : 0,
          eb_paise: ebAmount,
          total_paise: totalCombined,
          paid_paise: paidCombined,
          remaining_paise: remainingCombined,
          has_pending_report: hasPending,
          is_all_paid: isAllPaid,
          due_date: earliestDue,
        };
      }),
    [rentBills, ebByResidentId]
  );

  const filteredCombinedList = useMemo(
    () =>
      combinedBills.filter((c) => {
        if (activeResidentFilterId && c.resident_id !== activeResidentFilterId) {
          return false;
        }
        if (filterTab === 'REVIEW') return c.has_pending_report && !c.is_all_paid;
        if (filterTab === 'UNPAID') return c.remaining_paise > 0;
        if (filterTab === 'PAID') return c.is_all_paid;
        return true;
      }),
    [combinedBills, activeResidentFilterId, filterTab]
  );

  const filteredResidentName = useMemo(() => {
    if (!activeResidentFilterId) return '';
    const fromRent = rentByResidentId.get(activeResidentFilterId);
    if (fromRent) return fromRent.full_name;
    const fromEb = ebByResidentId.get(activeResidentFilterId);
    if (fromEb) return fromEb.full_name;
    const fromAll = allResidents.find((r) => r.id === activeResidentFilterId);
    if (fromAll) return fromAll.full_name;
    return 'Resident';
  }, [activeResidentFilterId, rentByResidentId, ebByResidentId, allResidents]);

  const duplicatePhoneResidentIds = useMemo(() => {
    const byId = new Map<string, { id: string; phone_number?: string | null }>();
    for (const r of rentBills) {
      byId.set(r.resident_id, {
        id: r.resident_id,
        phone_number: r.phone_number,
      });
    }
    for (const e of ebBills) {
      if (!byId.has(e.resident_id)) {
        byId.set(e.resident_id, {
          id: e.resident_id,
          phone_number: e.phone_number,
        });
      }
    }
    return findDuplicatePhones(Array.from(byId.values()));
  }, [rentBills, ebBills]);

  const unpaidReminderTargets = useMemo<UnpaidReminderTarget[]>(() => {
    if (billingMode === 'RENT') {
      return rentBills
        .filter(
          (r) =>
            r.status === 'unpaid' && !r.has_pending_report && r.total_paise > 0
        )
        .map((r) => ({
          residentId: r.resident_id,
          fullName: r.full_name,
          roomNumber: r.room_number,
          phoneNumber: r.phone_number,
          amountPaise: r.total_paise,
          billLabel: 'monthly rent',
          dueDateIso: r.due_date,
        }));
    }
    if (billingMode === 'EB') {
      return ebMetrics.ebBilledResidents
        .filter(
          (r) =>
            r.status === 'unpaid' && !r.has_pending_report && r.amount_paise > 0
        )
        .map((r) => ({
          residentId: r.resident_id,
          fullName: r.full_name,
          roomNumber: r.room_number,
          phoneNumber: r.phone_number,
          amountPaise: r.amount_paise,
          billLabel: 'electricity share',
          dueDateIso: r.due_date,
        }));
    }
    return combinedBills
      .filter((c) => c.remaining_paise > 0 && !c.has_pending_report)
      .map((c) => ({
        residentId: c.resident_id,
        fullName: c.full_name,
        roomNumber: c.room_number,
        phoneNumber: c.phone_number,
        amountPaise: c.remaining_paise,
        billLabel: 'combined PG bill (Rent + EB)',
        dueDateIso: c.due_date,
      }));
  }, [billingMode, rentBills, ebMetrics.ebBilledResidents, combinedBills]);

  const bulkContactIssueCount = useMemo(
    () =>
      unpaidReminderTargets.filter(
        (t) =>
          !buildWhatsAppReminderUrl(t.phoneNumber, 'x') ||
          duplicatePhoneResidentIds.has(t.residentId)
      ).length,
    [unpaidReminderTargets, duplicatePhoneResidentIds]
  );

  const summaryCounts = useMemo(() => {
    const currentTotalBilled =
      billingMode === 'RENT'
        ? rentMetrics.rentTotalBilledPaise
        : billingMode === 'EB'
          ? ebMetrics.ebTotalBilledPaise
          : rentMetrics.rentTotalBilledPaise + ebMetrics.ebTotalBilledPaise;
    const currentTotalCollected =
      billingMode === 'RENT'
        ? rentMetrics.rentTotalCollectedPaise
        : billingMode === 'EB'
          ? ebMetrics.ebTotalCollectedPaise
          : rentMetrics.rentTotalCollectedPaise +
            ebMetrics.ebTotalCollectedPaise;
    const currentUnpaidAmount =
      billingMode === 'RENT'
        ? rentMetrics.rentUnpaidPaise
        : billingMode === 'EB'
          ? ebMetrics.ebUnpaidPaise
          : rentMetrics.rentUnpaidPaise + ebMetrics.ebUnpaidPaise;
    const currentReviewCount =
      billingMode === 'RENT'
        ? rentMetrics.rentReviewCount
        : billingMode === 'EB'
          ? ebMetrics.ebReviewCount
          : combinedBills.filter((c) => c.has_pending_report && !c.is_all_paid)
              .length;
    const currentUnpaidCount =
      billingMode === 'RENT'
        ? rentMetrics.rentUnpaidCount + rentMetrics.rentUngeneratedCount
        : billingMode === 'EB'
          ? ebMetrics.ebUnpaidCount
          : combinedBills.filter((c) => c.remaining_paise > 0).length;
    const currentPaidCount =
      billingMode === 'RENT'
        ? rentMetrics.rentPaidCount
        : billingMode === 'EB'
          ? ebMetrics.ebPaidCount
          : combinedBills.filter((c) => c.is_all_paid).length;
    const currentTotalCount =
      billingMode === 'RENT'
        ? rentMetrics.rentTotalCount
        : billingMode === 'EB'
          ? ebMetrics.ebTotalCount
          : combinedBills.length;

    return {
      currentTotalBilled,
      currentTotalCollected,
      currentUnpaidAmount,
      currentReviewCount,
      currentUnpaidCount,
      currentPaidCount,
      currentTotalCount,
    };
  }, [billingMode, rentMetrics, ebMetrics, combinedBills]);

  const activeBillingRows = useMemo<ActiveBillingRow[]>(() => {
    if (loading || billingMode === 'EXPENSES') return [];
    if (billingMode === 'RENT') {
      return filteredRentList.map((item) => ({ mode: 'RENT', item }));
    }
    if (billingMode === 'EB') {
      return filteredEbList.map((item) => ({ mode: 'EB', item }));
    }
    return filteredCombinedList.map((item) => ({ mode: 'COMBINED', item }));
  }, [loading, billingMode, filteredRentList, filteredEbList, filteredCombinedList]);

  return {
    defaultRentRupees,
    missingRentResidents,
    unpaidExistingRentCount,
    existingEbRooms,
    ...rentMetrics,
    ...ebMetrics,
    ...summaryCounts,
    rentByResidentId,
    ebByResidentId,
    filteredResidentName,
    duplicatePhoneResidentIds,
    unpaidReminderTargets,
    bulkContactIssueCount,
    activeBillingRows,
  };
}
