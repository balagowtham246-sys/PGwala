import AsyncStorage from '@react-native-async-storage/async-storage';

import { normalizeAppError } from '@/lib/service-result';
import { getSignedPaymentProofUrl } from '@/lib/supabase';

import type {
  OwnerBillingSnapshot,
  RawChargeRow,
  RawOwnerOptInRow,
  RawOwnerReportRow,
  RawOwnerResidentRow,
  RawPaymentAllocRow,
  RawStudentReportRow,
  RawWmPendingRequestRow,
  ResidentEbBillItem,
  ResidentRentBillItem,
  RoomResidentInfo,
  SettledPaymentInfo,
  StudentBillCardItem,
  StudentBillingSnapshot,
} from './billing.types';

export const BILLING_CACHE_PREFIX = 'billing:';

const STORAGE_PROPERTY_META_PREFIX = '@pgwala_property_meta:';

export function buildPaymentAllocationMap(
  allocData: RawPaymentAllocRow[] | null | undefined
): Map<string, SettledPaymentInfo> {
  const paymentMap = new Map<string, SettledPaymentInfo>();
  if (allocData) {
    for (const a of allocData) {
      const p = Array.isArray(a.payment) ? a.payment[0] : a.payment;
      const allocPaise = Number(a.settled_amount_paise ?? 0);
      const existing = paymentMap.get(a.charge_id);
      if (p) {
        paymentMap.set(a.charge_id, {
          id: p.id || existing?.id || '',
          receipt: p.receipt_number || existing?.receipt || '',
          date: p.payment_date || existing?.date || '',
          method: p.method || existing?.method || '',
          paidPaise: (existing?.paidPaise ?? 0) + (allocPaise > 0 ? allocPaise : 0),
        });
      } else if (existing && allocPaise > 0) {
        paymentMap.set(a.charge_id, {
          ...existing,
          paidPaise: existing.paidPaise + allocPaise,
        });
      }
    }
  }
  return paymentMap;
}

export function buildOwnerBillingSnapshot(params: {
  propertyId: string;
  propertyName: string;
  residents: RawOwnerResidentRow[];
  optIns: RawOwnerOptInRow[];
  wmPendingRequests: RawWmPendingRequestRow[];
  charges: RawChargeRow[];
  reports: RawOwnerReportRow[];
  paymentMap: Map<string, SettledPaymentInfo>;
}): OwnerBillingSnapshot {
  const {
    propertyId,
    propertyName,
    residents,
    optIns,
    wmPendingRequests,
    charges,
    reports,
    paymentMap,
  } = params;

  const availableRooms = Array.from(
    new Set(residents.map((r) => r.room_number))
  ).sort();
  const allResidents: RoomResidentInfo[] = residents.map((r) => ({
    id: r.id,
    full_name: r.full_name,
    room_number: r.room_number,
  }));

  if (residents.length === 0) {
    return {
      propertyId,
      propertyName,
      rentBills: [],
      ebBills: [],
      allResidents,
      availableRooms,
    };
  }

  const wmMap = new Map<string, boolean>();
  for (const o of optIns) {
    wmMap.set(o.resident_id, o.is_enabled);
  }

  const wmPendingRequestSet = new Set<string>();
  for (const req of wmPendingRequests) {
    wmPendingRequestSet.add(req.resident_id);
  }

  const rentChargeMap = new Map<string, RawChargeRow>();
  const ebChargeMap = new Map<string, RawChargeRow>();
  for (const c of charges) {
    if (c.category === 'rent') {
      rentChargeMap.set(c.resident_id, c);
    } else if (c.category === 'electricity') {
      ebChargeMap.set(c.resident_id, c);
    }
  }

  const reportByChargeMap = new Map<string, RawOwnerReportRow>();
  for (const rep of reports) {
    if (rep.charge_id && !reportByChargeMap.has(rep.charge_id)) {
      reportByChargeMap.set(rep.charge_id, rep);
    }
  }

  const rentBills: ResidentRentBillItem[] = residents.map((r) => {
    const optWm = wmMap.get(r.id) ?? false;
    const defaultRent = r.monthly_rent_paise || 800000;
    const chg = rentChargeMap.get(r.id);
    const rep = chg ? reportByChargeMap.get(chg.id) : null;
    const isPendingReport = rep?.status === 'pending';
    const isRejectedReport = rep?.status === 'rejected';

    const isAc = Boolean(r.is_ac);
    const defaultAcPaise = isAc ? 50000 : 0;

    if (chg) {
      const isSettled = chg.status === 'settled';
      const pInfo = paymentMap.get(chg.id);
      const paidPaise = isSettled
        ? chg.amount_paise
        : Math.min(chg.amount_paise, pInfo?.paidPaise ?? 0);
      const remainingPaise = Math.max(0, chg.amount_paise - paidPaise);

      return {
        resident_id: r.id,
        full_name: r.full_name,
        room_number: r.room_number,
        phone_number: r.phone_number,
        opt_in_wm: optWm,
        is_ac: isAc,
        wm_request_pending: wmPendingRequestSet.has(r.id),
        monthly_rent_paise: defaultRent,
        charge_id: chg.id,
        rent_paise: chg.rent_amount_paise || defaultRent,
        wm_paise: chg.wm_amount_paise || (optWm ? 50000 : 0),
        ac_paise: chg.ac_amount_paise ?? defaultAcPaise,
        total_paise: chg.amount_paise,
        paid_paise: paidPaise,
        remaining_paise: remainingPaise,
        status: isSettled ? 'paid' : 'unpaid',
        has_pending_report: isPendingReport,
        pending_report: isPendingReport && rep ? rep : null,
        rejected_report:
          isRejectedReport && rep
            ? { id: rep.id, rejection_reason: rep.rejection_reason }
            : null,
        receipt_number: pInfo?.receipt || null,
        paid_date: pInfo?.date || null,
        paid_method: pInfo?.method || null,
        due_date: chg.due_date || null,
      };
    }

    return {
      resident_id: r.id,
      full_name: r.full_name,
      room_number: r.room_number,
      phone_number: r.phone_number,
      opt_in_wm: optWm,
      is_ac: isAc,
      wm_request_pending: wmPendingRequestSet.has(r.id),
      monthly_rent_paise: defaultRent,
      charge_id: null,
      rent_paise: defaultRent,
      wm_paise: optWm ? 50000 : 0,
      ac_paise: defaultAcPaise,
      total_paise: defaultRent + (optWm ? 50000 : 0) + defaultAcPaise,
      status: 'not_generated',
      has_pending_report: false,
      pending_report: null,
      rejected_report: null,
      receipt_number: null,
      paid_date: null,
      paid_method: null,
    };
  });

  const ebBills: ResidentEbBillItem[] = residents.map((r) => {
    const chg = ebChargeMap.get(r.id);
    const rep = chg ? reportByChargeMap.get(chg.id) : null;
    const isPendingReport = rep?.status === 'pending';
    const isRejectedReport = rep?.status === 'rejected';

    if (chg) {
      const isSettled = chg.status === 'settled';
      const pInfo = paymentMap.get(chg.id);
      const paidPaise = isSettled
        ? chg.amount_paise
        : Math.min(chg.amount_paise, pInfo?.paidPaise ?? 0);
      const remainingPaise = Math.max(0, chg.amount_paise - paidPaise);

      return {
        resident_id: r.id,
        full_name: r.full_name,
        room_number: r.room_number,
        phone_number: r.phone_number,
        charge_id: chg.id,
        amount_paise: chg.amount_paise,
        paid_paise: paidPaise,
        remaining_paise: remainingPaise,
        status: isSettled ? 'paid' : 'unpaid',
        has_pending_report: isPendingReport,
        pending_report: isPendingReport && rep ? rep : null,
        rejected_report:
          isRejectedReport && rep
            ? { id: rep.id, rejection_reason: rep.rejection_reason }
            : null,
        receipt_number: pInfo?.receipt || null,
        paid_date: pInfo?.date || null,
        paid_method: pInfo?.method || null,
        due_date: chg.due_date || null,
      };
    }

    return {
      resident_id: r.id,
      full_name: r.full_name,
      room_number: r.room_number,
      phone_number: r.phone_number,
      charge_id: null,
      amount_paise: 0,
      status: 'not_generated',
      has_pending_report: false,
      pending_report: null,
      rejected_report: null,
      receipt_number: null,
      paid_date: null,
      paid_method: null,
    };
  });

  return {
    propertyId,
    propertyName,
    rentBills,
    ebBills,
    allResidents,
    availableRooms,
  };
}

export function extractPaymentProofStoragePath(
  pathOrUrl: string | null | undefined
): string | null {
  if (!pathOrUrl) return null;
  const trimmed = pathOrUrl.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('file:') ||
    trimmed.startsWith('ph:') ||
    trimmed.startsWith('content:')
  ) {
    return null;
  }

  const publicPrefix = '/storage/v1/object/public/payment-proofs/';
  const signPrefix = '/storage/v1/object/sign/payment-proofs/';

  if (trimmed.includes(publicPrefix)) {
    const part = trimmed.split(publicPrefix)[1];
    return part ? decodeURIComponent(part.split('?')[0]) : null;
  }
  if (trimmed.includes(signPrefix)) {
    const part = trimmed.split(signPrefix)[1];
    return part ? decodeURIComponent(part.split('?')[0]) : null;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  return trimmed.replace(/^\/+/, '');
}

/**
 * Resolves a time-limited signed URL for a payment proof stored in `payment-proofs`.
 */
export async function resolvePaymentProofUrl(
  pathOrUrl: string | null | undefined
): Promise<string | null> {
  if (!pathOrUrl) return null;
  try {
    return await getSignedPaymentProofUrl(pathOrUrl);
  } catch (err) {
    console.warn(
      '[BillingService] Failed to sign proof url:',
      normalizeAppError(err).message
    );
    return pathOrUrl;
  }
}

export async function readLocalPropertyUpiMeta(
  propId: string | null,
  initial: { ownerUpiId: string | null; ownerUpiPayeeName: string | null }
): Promise<{ ownerUpiId: string | null; ownerUpiPayeeName: string | null }> {
  let { ownerUpiId, ownerUpiPayeeName } = initial;
  if (!propId || (ownerUpiId && ownerUpiPayeeName)) {
    return { ownerUpiId, ownerUpiPayeeName };
  }

  try {
    const rawMeta = await AsyncStorage.getItem(
      `${STORAGE_PROPERTY_META_PREFIX}${propId}`
    );
    if (rawMeta) {
      const parsed = JSON.parse(rawMeta) as {
        upi_id?: string | null;
        upi_payee_name?: string | null;
        upiId?: string | null;
        upiPayeeName?: string | null;
      };
      if (!ownerUpiId) {
        ownerUpiId = (parsed.upi_id ?? parsed.upiId)?.trim() || null;
      }
      if (!ownerUpiPayeeName) {
        ownerUpiPayeeName =
          (parsed.upi_payee_name ?? parsed.upiPayeeName)?.trim() || null;
      }
    }
  } catch {
    // Non-fatal fallback read
  }

  return { ownerUpiId, ownerUpiPayeeName };
}

export function buildStudentBillingSnapshot(params: {
  residentId: string;
  residentName: string;
  roomNumber: string;
  propertyName: string;
  ownerUpiId: string | null;
  ownerUpiPayeeName: string | null;
  charges: RawChargeRow[];
  reports: RawStudentReportRow[];
  paymentMap: Map<string, SettledPaymentInfo>;
}): StudentBillingSnapshot {
  const {
    residentId,
    residentName,
    roomNumber,
    propertyName,
    ownerUpiId,
    ownerUpiPayeeName,
    charges,
    reports,
    paymentMap,
  } = params;

  const pendingReportMap = new Map<string, RawStudentReportRow>();
  for (const rep of reports) {
    if (rep.charge_id && !pendingReportMap.has(rep.charge_id)) {
      pendingReportMap.set(rep.charge_id, rep);
    }
  }

  // Defensively filter out cancelled charges even if an older RPC/cache returned them.
  const activeCharges = charges.filter((c) => c.status !== 'cancelled');

  const allBills: StudentBillCardItem[] = activeCharges
    .map((c) => {
      const billingStart = c.billing_period_start || '';
      const d = new Date(billingStart);
      const monthLabel = !isNaN(d.getTime())
        ? d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
        : billingStart;

      const isSettled = c.status === 'settled';
      const pInfo = paymentMap.get(c.id);
      const pRep = pendingReportMap.get(c.id);
      const isRent = c.category === 'rent';
      const paidPaise = isSettled
        ? c.amount_paise
        : Math.min(c.amount_paise, pInfo?.paidPaise ?? 0);
      const remainingPaise = Math.max(0, c.amount_paise - paidPaise);

      return {
        charge_id: c.id,
        category: c.category as 'rent' | 'electricity',
        title: isRent ? 'Room Rent Bill' : 'Electricity (EB) Bill',
        month_label: monthLabel,
        billing_month: billingStart,
        due_date: c.due_date || '',
        rent_paise: isRent ? c.rent_amount_paise || c.amount_paise : undefined,
        wm_paise: isRent ? c.wm_amount_paise || 0 : undefined,
        ac_paise: isRent ? c.ac_amount_paise || 0 : undefined,
        total_paise: c.amount_paise,
        paid_paise: paidPaise,
        remaining_paise: remainingPaise,
        status: (isSettled ? 'paid' : 'unpaid') as 'paid' | 'unpaid',
        receipt_number: pInfo?.receipt || null,
        paid_date: pInfo?.date || null,
        paid_method: pInfo?.method || null,
        payment_id: pInfo?.id || null,
        pending_report: pRep
          ? {
              id: pRep.id,
              claimed_method: pRep.claimed_method,
              amount_paise: pRep.amount_paise,
              reference_number: pRep.reference_number,
              screenshot_url: pRep.screenshot_url,
              notes: pRep.notes,
              created_at: pRep.created_at,
              status: pRep.status,
              rejection_reason: pRep.rejection_reason,
            }
          : null,
      };
    })
    .sort((a, b) => {
      const monthCmp = b.billing_month.localeCompare(a.billing_month);
      if (monthCmp !== 0) return monthCmp;
      if (a.category === b.category) return 0;
      return a.category === 'rent' ? -1 : 1;
    });

  // Never pair Rent from one month with EB from a different month.
  const latestMonthKey = allBills[0]?.billing_month ?? null;
  const currentRentBill = latestMonthKey
    ? allBills.find(
        (b) => b.billing_month === latestMonthKey && b.category === 'rent'
      ) ?? null
    : null;
  const currentEbBill = latestMonthKey
    ? allBills.find(
        (b) =>
          b.billing_month === latestMonthKey && b.category === 'electricity'
      ) ?? null
    : null;

  const unpaidBills = allBills.filter((b) => b.status !== 'paid');
  const pastBills =
    unpaidBills.length > 0
      ? allBills.filter((b) => b.status === 'paid')
      : allBills.filter(
          (b) =>
            b.status === 'paid' &&
            b.charge_id !== currentRentBill?.charge_id &&
            b.charge_id !== currentEbBill?.charge_id
        );

  return {
    residentId,
    residentName,
    roomNumber,
    propertyName,
    ownerUpiId,
    ownerUpiPayeeName,
    currentRentBill,
    currentEbBill,
    unpaidBills,
    pastBills,
  };
}
