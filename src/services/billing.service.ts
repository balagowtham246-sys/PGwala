import AsyncStorage from '@react-native-async-storage/async-storage';

import { endTrace, recordRoundTrip, startTrace } from '@/lib/perf-monitor';
import { uploadStorageWithRetry } from '@/lib/image-upload';
import { invalidatePrefix } from '@/lib/query-cache';
import {
  fail,
  normalizeAppError,
  ok,
  ServiceResult,
} from '@/lib/service-result';
import {
  decodeBase64ToBytes,
  getSignedPaymentProofUrl,
  supabase,
} from '@/lib/supabase';

export type PaymentMethod = 'cash' | 'upi';
export type BillingMode = 'RENT' | 'EB' | 'COMBINED' | 'EXPENSES';
export type BillingFilterTab = 'ALL' | 'REVIEW' | 'UNPAID' | 'PAID';

export interface PendingPaymentReport {
  id: string;
  claimed_method: PaymentMethod;
  amount_paise: number;
  payment_date: string;
  reference_number: string | null;
  screenshot_url: string | null;
  notes: string | null;
  normalized_utr?: string | null;
}

export interface RejectedPaymentReport {
  id: string;
  rejection_reason: string | null;
}

export interface ResidentRentBillItem {
  resident_id: string;
  full_name: string;
  room_number: string;
  phone_number: string | null;
  opt_in_wm: boolean;
  is_ac?: boolean;
  wm_request_pending?: boolean;
  monthly_rent_paise: number;
  charge_id: string | null;
  rent_paise: number;
  wm_paise: number;
  ac_paise?: number;
  total_paise: number;
  paid_paise?: number;
  remaining_paise?: number;
  status: 'paid' | 'unpaid' | 'not_generated';
  has_pending_report: boolean;
  pending_report?: PendingPaymentReport | null;
  rejected_report?: RejectedPaymentReport | null;
  receipt_number?: string | null;
  paid_date?: string | null;
  paid_method?: string | null;
  due_date?: string | null;
}

export interface ResidentEbBillItem {
  resident_id: string;
  full_name: string;
  room_number: string;
  phone_number: string | null;
  charge_id: string | null;
  amount_paise: number;
  paid_paise?: number;
  remaining_paise?: number;
  status: 'paid' | 'unpaid' | 'not_generated';
  has_pending_report: boolean;
  pending_report?: PendingPaymentReport | null;
  rejected_report?: RejectedPaymentReport | null;
  receipt_number?: string | null;
  paid_date?: string | null;
  paid_method?: string | null;
  due_date?: string | null;
}

export interface CombinedBillItem {
  resident_id: string;
  full_name: string;
  room_number: string;
  phone_number: string | null;
  rent_paise: number;
  wm_paise: number;
  eb_paise: number;
  total_paise: number;
  paid_paise: number;
  remaining_paise: number;
  has_pending_report: boolean;
  is_all_paid: boolean;
  due_date: string | null;
}

export interface RoomResidentInfo {
  id: string;
  full_name: string;
  room_number: string;
}

export interface ReviewPaymentItem {
  full_name: string;
  room_number: string;
  charge_id: string;
  bill_title: string;
  report: PendingPaymentReport;
}

export interface OwnerBillingSnapshot {
  propertyId: string | null;
  propertyName: string;
  rentBills: ResidentRentBillItem[];
  ebBills: ResidentEbBillItem[];
  allResidents: RoomResidentInfo[];
  availableRooms: string[];
}

export interface StudentPaymentReport {
  id: string;
  claimed_method: PaymentMethod;
  amount_paise: number;
  reference_number: string | null;
  screenshot_url: string | null;
  notes: string | null;
  created_at: string;
  status: 'pending' | 'rejected' | 'approved';
  rejection_reason?: string | null;
}

export interface StudentBillCardItem {
  charge_id: string;
  category: 'rent' | 'electricity';
  title: string;
  month_label: string;
  billing_month: string;
  due_date: string;
  rent_paise?: number;
  wm_paise?: number;
  ac_paise?: number;
  total_paise: number;
  paid_paise?: number;
  remaining_paise?: number;
  status: 'paid' | 'unpaid';
  receipt_number?: string | null;
  paid_date?: string | null;
  paid_method?: string | null;
  payment_id?: string | null;
  pending_report?: StudentPaymentReport | null;
}

export interface StudentBillingSnapshot {
  residentId: string | null;
  residentName: string;
  roomNumber: string;
  propertyName: string;
  ownerUpiId?: string | null;
  ownerUpiPayeeName?: string | null;
  currentRentBill: StudentBillCardItem | null;
  currentEbBill: StudentBillCardItem | null;
  unpaidBills: StudentBillCardItem[];
  pastBills: StudentBillCardItem[];
}

export interface SwrReadOptions<T> {
  forceNetwork?: boolean;
  onCachedData?: (cached: T) => void;
}

export interface GetOwnerBillingParams {
  userId: string;
  selectedPropertyId?: string | null;
  selectedPropertyName?: string | null;
  monthIsoStart: string;
}

export interface GenerateMonthlyBillsParams {
  propertyId: string;
  monthIsoStart: string;
  rentPaise: number | null;
}

export interface GenerateMonthlyBillsResult {
  created_count: number;
  updated_count: number;
  skipped_count: number;
}

export interface UpdateResidentRentParams {
  propertyId: string;
  residentId: string;
  rentPaise: number;
  monthIsoStart: string;
}

export interface AllocateEbBillParams {
  propertyId: string;
  roomNumber: string;
  monthIsoStart: string;
  monthIsoEnd: string;
  dueIsoDate: string;
  totalPaise: number;
  residentIds: string[];
  notes: string;
}

export interface ToggleWmBillingParams {
  propertyId: string;
  residentId: string;
  isEnabled: boolean;
  monthIsoStart: string;
}

export interface ConfirmMonthlyPaymentParams {
  chargeId: string;
  reportId?: string | null;
  method?: PaymentMethod;
}

export interface ConfirmMonthlyPaymentResult {
  receipt_number: string;
}

export interface RecordPartialPaymentParams {
  chargeId: string;
  amountPaise: number;
  method?: PaymentMethod;
  notes?: string | null;
  reportId?: string | null;
}

export interface RecordPartialPaymentResult {
  receipt_number: string;
  allocated_paise: number;
  unallocated_paise: number;
  total_paid_paise: number;
  remaining_paise: number;
  is_fully_settled: boolean;
}

export interface RejectPaymentReportParams {
  reportId: string;
  rejectionReason: string;
  screenshotUrl?: string | null;
}

export interface SubmitStudentPaymentProofParams {
  residentId: string;
  chargeId: string;
  paymentMethod: PaymentMethod;
  referenceNumber?: string;
  notes?: string;
  screenshot?: { uri: string; base64?: string | null } | null;
}

interface RawChargeRow {
  id: string;
  resident_id: string;
  category: string;
  amount_paise: number;
  rent_amount_paise: number | null;
  wm_amount_paise: number | null;
  ac_amount_paise?: number | null;
  status: string;
  due_date: string | null;
  billing_period_start?: string;
}

interface RawOwnerReportRow {
  id: string;
  resident_id: string;
  charge_id: string | null;
  amount_paise: number;
  claimed_method: PaymentMethod;
  payment_date: string;
  reference_number: string | null;
  screenshot_url: string | null;
  notes: string | null;
  status: string;
  rejection_reason: string | null;
  normalized_utr?: string | null;
}

interface RawStudentReportRow {
  id: string;
  charge_id: string | null;
  amount_paise: number;
  claimed_method: PaymentMethod;
  reference_number: string | null;
  screenshot_url: string | null;
  notes: string | null;
  status: 'pending' | 'rejected' | 'approved';
  rejection_reason: string | null;
  created_at: string;
}

interface RawPaymentAllocRow {
  charge_id: string;
  settled_amount_paise?: number;
  payment:
    | {
        id?: string;
        receipt_number: string;
        payment_date: string;
        method: string;
      }
    | {
        id?: string;
        receipt_number: string;
        payment_date: string;
        method: string;
      }[]
    | null;
}

interface RawOwnerResidentRow {
  id: string;
  full_name: string;
  room_number: string;
  phone_number: string | null;
  monthly_rent_paise: number | null;
  is_active: boolean;
  is_ac?: boolean | null;
}

interface RawOwnerOptInRow {
  resident_id: string;
  is_enabled: boolean;
}

interface RawWmPendingRequestRow {
  resident_id: string;
}

interface RawOwnerBillingRpcResponse {
  success?: boolean;
  error?: string;
  property?: { id: string; name: string } | null;
  residents?: RawOwnerResidentRow[];
  opt_ins?: RawOwnerOptInRow[];
  wm_pending_requests?: RawWmPendingRequestRow[];
  charges?: RawChargeRow[];
  reports?: RawOwnerReportRow[];
  payment_allocations?: RawPaymentAllocRow[];
}

interface RawStudentBillingRpcResponse {
  success?: boolean;
  error?: string;
  resident?: {
    id: string;
    property_id: string | null;
    full_name: string;
    room_number: string;
    property_name: string | null;
    owner_upi_id: string | null;
    owner_upi_payee_name: string | null;
  } | null;
  charges?: RawChargeRow[];
  reports?: RawStudentReportRow[];
  payment_allocations?: RawPaymentAllocRow[];
}

interface SettledPaymentInfo {
  id: string;
  receipt: string;
  date: string;
  method: string;
  paidPaise: number;
}

function buildPaymentAllocationMap(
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

function buildOwnerBillingSnapshot(params: {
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

export const BILLING_CACHE_PREFIX = 'billing:';

/**
 * Fetches owner billing state for a property and month via the single-roundtrip
 * `get_owner_billing_summary` RPC.
 */
export async function getOwnerBilling(
  params: GetOwnerBillingParams
): Promise<ServiceResult<OwnerBillingSnapshot>> {
  const { selectedPropertyId, selectedPropertyName, monthIsoStart } = params;
  const traceLabel = `billing:owner:${selectedPropertyId || 'auto'}:${monthIsoStart.slice(0, 7)}`;
  startTrace(traceLabel);

  try {
    const activePropId = selectedPropertyId || null;
    const activePropName = selectedPropertyName || null;

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      'get_owner_billing_summary',
      {
        p_property_id: activePropId,
        p_billing_month: monthIsoStart,
      }
    );
    recordRoundTrip(traceLabel, 1);

    if (rpcError) throw rpcError;

    const payload = rpcData as RawOwnerBillingRpcResponse | null;
    if (!payload || payload.success === false) {
      throw new Error(
        payload?.error || 'Could not load billing information.'
      );
    }

    if (!payload.property?.id) {
      return ok({
        propertyId: null,
        propertyName: activePropName || 'My PG',
        rentBills: [],
        ebBills: [],
        allResidents: [],
        availableRooms: [],
      });
    }

    const resolvedPropertyId = payload.property.id;
    const resolvedPropertyName =
      activePropName || payload.property.name || 'My PG';
    const paymentMap = buildPaymentAllocationMap(payload.payment_allocations);
    const snapshot = buildOwnerBillingSnapshot({
      propertyId: resolvedPropertyId,
      propertyName: resolvedPropertyName,
      residents: payload.residents ?? [],
      optIns: payload.opt_ins ?? [],
      wmPendingRequests: payload.wm_pending_requests ?? [],
      charges: payload.charges ?? [],
      reports: payload.reports ?? [],
      paymentMap,
    });

    return ok(snapshot);
  } catch (err) {
    return fail(err, 'Could not load billing information.');
  } finally {
    endTrace(traceLabel);
  }
}

/**
 * Generates or updates monthly rent bills (strictly online RPC).
 */
export async function generateMonthlyBills(
  params: GenerateMonthlyBillsParams
): Promise<ServiceResult<GenerateMonthlyBillsResult>> {
  const traceLabel = `billing:rpc:generate_monthly_bills:${params.propertyId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc('generate_monthly_bills', {
      p_property_id: params.propertyId,
      p_billing_month: params.monthIsoStart,
      p_default_rent_paise: params.rentPaise,
    });
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Failed to generate bills.');
    }

    await invalidatePrefix(BILLING_CACHE_PREFIX);
    return ok({
      created_count: data.created_count || 0,
      updated_count: data.updated_count || 0,
      skipped_count: data.skipped_count || 0,
    });
  } catch (err) {
    return fail(err, 'Could not generate rent bills.');
  } finally {
    endTrace(traceLabel);
  }
}

/**
 * Updates monthly rent for a single resident (strictly online RPC).
 */
export async function updateResidentRent(
  params: UpdateResidentRentParams
): Promise<ServiceResult<null>> {
  const traceLabel = `billing:rpc:update_resident_rent:${params.residentId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc('update_resident_rent', {
      p_property_id: params.propertyId,
      p_resident_id: params.residentId,
      p_rent_paise: params.rentPaise,
      p_billing_month: params.monthIsoStart,
    });
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Failed to update rent.');
    }

    await invalidatePrefix(BILLING_CACHE_PREFIX);
    return ok(null);
  } catch (err) {
    return fail(err, 'Could not update rent amount.');
  } finally {
    endTrace(traceLabel);
  }
}

/**
 * Splits and allocates a room electricity bill across occupants (strictly online RPC).
 */
export async function allocateEbBill(
  params: AllocateEbBillParams
): Promise<ServiceResult<null>> {
  const traceLabel = `billing:rpc:allocate_eb_bill:${params.propertyId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc('allocate_eb_bill', {
      p_property_id: params.propertyId,
      p_room_number: params.roomNumber,
      p_period_start: params.monthIsoStart,
      p_period_end: params.monthIsoEnd,
      p_due_date: params.dueIsoDate,
      p_total_amount_paise: params.totalPaise,
      p_resident_ids: params.residentIds,
      p_notes: params.notes,
    });
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Failed to allocate EB bill.');
    }

    await invalidatePrefix(BILLING_CACHE_PREFIX);
    return ok(null);
  } catch (err) {
    return fail(err, 'Could not split EB bill.');
  } finally {
    endTrace(traceLabel);
  }
}

/**
 * Toggles a resident's washing machine billing opt-in (strictly online RPC).
 */
export async function toggleResidentWmBilling(
  params: ToggleWmBillingParams
): Promise<ServiceResult<null>> {
  const traceLabel = `billing:rpc:toggle_resident_wm_billing:${params.residentId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc('toggle_resident_wm_billing', {
      p_property_id: params.propertyId,
      p_resident_id: params.residentId,
      p_is_enabled: params.isEnabled,
      p_billing_month: params.monthIsoStart,
    });
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Failed to toggle washing machine.');
    }

    await invalidatePrefix(BILLING_CACHE_PREFIX);
    return ok(null);
  } catch (err) {
    return fail(err, 'Could not update washing machine setting.');
  } finally {
    endTrace(traceLabel);
  }
}

/**
 * Confirms a monthly payment (cash or student-submitted UPI proof) strictly online.
 */
export async function confirmMonthlyPayment(
  params: ConfirmMonthlyPaymentParams
): Promise<ServiceResult<ConfirmMonthlyPaymentResult>> {
  const traceLabel = `billing:rpc:confirm_monthly_payment:${params.chargeId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc('confirm_monthly_payment', {
      p_charge_id: params.chargeId,
      p_report_id: params.reportId || undefined,
      p_method: params.method || 'upi',
      p_notes: params.reportId
        ? 'Payment confirmed via student app proof'
        : 'Payment received directly in person (Cash)',
    });
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Failed to confirm payment.');
    }

    await invalidatePrefix(BILLING_CACHE_PREFIX);
    return ok({ receipt_number: data.receipt_number });
  } catch (err) {
    return fail(err, 'Could not confirm payment.');
  } finally {
    endTrace(traceLabel);
  }
}

/**
 * Records a full, partial, or advance payment against a monthly charge.
 */
export async function recordPartialPayment(
  params: RecordPartialPaymentParams
): Promise<ServiceResult<RecordPartialPaymentResult>> {
  const traceLabel = `billing:rpc:record_partial_payment:${params.chargeId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc('record_partial_payment', {
      p_charge_id: params.chargeId,
      p_amount_paise: Math.round(params.amountPaise),
      p_method: params.method || 'cash',
      p_notes: params.notes || undefined,
      p_report_id: params.reportId || undefined,
    });
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Failed to record payment.');
    }

    await invalidatePrefix(BILLING_CACHE_PREFIX);
    return ok({
      receipt_number: data.receipt_number,
      allocated_paise: Number(data.allocated_paise ?? params.amountPaise),
      unallocated_paise: Number(data.unallocated_paise ?? 0),
      total_paid_paise: Number(data.total_paid_paise ?? params.amountPaise),
      remaining_paise: Number(data.remaining_paise ?? 0),
      is_fully_settled: Boolean(data.is_fully_settled),
    });
  } catch (err) {
    return fail(err, 'Could not record payment.');
  } finally {
    endTrace(traceLabel);
  }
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
 * Rejects a student payment report with an owner reason (strictly online RPC)
 * and best-effort deletes the rejected screenshot from `payment-proofs` storage.
 */
export async function rejectStudentPaymentReport(
  params: RejectPaymentReportParams
): Promise<ServiceResult<null>> {
  const traceLabel = `billing:rpc:reject_student_payment_report:${params.reportId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc(
      'reject_student_payment_report',
      {
        p_report_id: params.reportId,
        p_rejection_reason: params.rejectionReason,
      }
    );
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Failed to reject payment proof.');
    }

    const storagePath = extractPaymentProofStoragePath(
      (typeof data.screenshot_url === 'string' ? data.screenshot_url : null) ??
        params.screenshotUrl
    );
    if (storagePath && supabase.storage?.from) {
      try {
        await supabase.storage.from('payment-proofs').remove([storagePath]);
      } catch {
        // Non-fatal: report rejection already succeeded
      }
    }

    await invalidatePrefix(BILLING_CACHE_PREFIX);
    return ok(null);
  } catch (err) {
    return fail(err, 'Could not reject payment report.');
  } finally {
    endTrace(traceLabel);
  }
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

const STORAGE_PROPERTY_META_PREFIX = '@pgwala_property_meta:';

async function readLocalPropertyUpiMeta(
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

function buildStudentBillingSnapshot(params: {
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

export interface PreResolvedStudentContext {
  residentId: string;
  residentName: string;
  roomNumber: string;
  propertyId: string;
  propertyName: string;
  ownerUpiId?: string | null;
  ownerUpiPayeeName?: string | null;
}

/**
 * Fetches student billing snapshot (current & past charges, payment reports, receipts)
 * via the single-roundtrip `get_student_billing_summary` RPC.
 */
export async function getStudentBilling(
  userId: string,
  options?: {
    residentContext?: PreResolvedStudentContext | null;
  }
): Promise<ServiceResult<StudentBillingSnapshot>> {
  const traceLabel = `billing:student:${userId}`;
  startTrace(traceLabel);

  try {
    const { data: rpcData, error: rpcError } = await supabase.rpc(
      'get_student_billing_summary',
      {
        p_resident_id: options?.residentContext?.residentId ?? null,
      }
    );
    recordRoundTrip(traceLabel, 1);

    if (rpcError) throw rpcError;

    const payload = rpcData as RawStudentBillingRpcResponse | null;
    if (!payload || payload.success === false) {
      throw new Error(
        payload?.error || 'Could not load your billing details.'
      );
    }

    if (!payload.resident?.id) {
      return ok({
        residentId: null,
        residentName: 'Resident',
        roomNumber: '',
        propertyName: 'My PG',
        ownerUpiId: null,
        ownerUpiPayeeName: null,
        currentRentBill: null,
        currentEbBill: null,
        unpaidBills: [],
        pastBills: [],
      });
    }

    const res = payload.resident;
    const propId =
      res.property_id || options?.residentContext?.propertyId || null;
    const upiMeta = await readLocalPropertyUpiMeta(propId, {
      ownerUpiId:
        res.owner_upi_id?.trim() ||
        options?.residentContext?.ownerUpiId?.trim() ||
        null,
      ownerUpiPayeeName:
        res.owner_upi_payee_name?.trim() ||
        options?.residentContext?.ownerUpiPayeeName?.trim() ||
        null,
    });

    const snapshot = buildStudentBillingSnapshot({
      residentId: res.id,
      residentName:
        res.full_name || options?.residentContext?.residentName || 'Resident',
      roomNumber:
        res.room_number || options?.residentContext?.roomNumber || '',
      propertyName:
        res.property_name ||
        options?.residentContext?.propertyName ||
        'My PG',
      ownerUpiId: upiMeta.ownerUpiId,
      ownerUpiPayeeName: upiMeta.ownerUpiPayeeName,
      charges: payload.charges ?? [],
      reports: payload.reports ?? [],
      paymentMap: buildPaymentAllocationMap(payload.payment_allocations),
    });

    return ok(snapshot);
  } catch (err) {
    return fail(err, 'Could not load your billing details.');
  } finally {
    endTrace(traceLabel);
  }
}

const inFlightPaymentProofs = new Map<string, Promise<ServiceResult<null>>>();

/**
 * Uploads optional payment screenshot to `payment-proofs` storage bucket and
 * submits the payment proof via RPC (strictly online). Coalesces concurrent
 * double-tap submissions for the same resident + chargeId.
 */
export async function submitStudentPaymentProof(
  params: SubmitStudentPaymentProofParams
): Promise<ServiceResult<null>> {
  const flightKey = `${params.residentId}:${params.chargeId}`;
  const existingFlight = inFlightPaymentProofs.get(flightKey);
  if (existingFlight) {
    return existingFlight;
  }

  const run = (async (): Promise<ServiceResult<null>> => {
    const traceLabel = `billing:rpc:submit_student_payment_proof:${params.chargeId}`;
    startTrace(traceLabel);
    try {
      let uploadedScreenshotPath: string | null = null;

      if (params.screenshot?.base64) {
        try {
          const fileExt =
            params.screenshot.uri.split('.').pop()?.toLowerCase() || 'jpg';
          const fileName = `${params.residentId}/${Date.now()}_${params.chargeId}.${fileExt}`;
          const bytes = decodeBase64ToBytes(params.screenshot.base64);

          const { error: uploadErr } = await uploadStorageWithRetry({
            bucket: 'payment-proofs',
            path: fileName,
            bytes,
            fileUri: params.screenshot.uri,
            contentType: `image/${fileExt === 'png' ? 'png' : 'jpeg'}`,
            upsert: true,
            maxAttempts: 2,
          });
          recordRoundTrip(traceLabel, 1);

          if (uploadErr) {
            throw new Error(`Storage upload failed: ${uploadErr.message}`);
          }

          uploadedScreenshotPath = fileName;
        } catch (uploadException) {
          const appErr = normalizeAppError(
            uploadException,
            'Failed to upload payment screenshot. Please try again.'
          );
          throw new Error(appErr.message);
        }
      } else if (params.screenshot && !params.screenshot.base64) {
        throw new Error(
          'Image data could not be processed. Please select the screenshot again.'
        );
      }

      const rpcPayload: Record<string, unknown> = {
        p_charge_id: params.chargeId,
        p_claimed_method: params.paymentMethod,
        p_screenshot_url: uploadedScreenshotPath || undefined,
        p_reference_number: params.referenceNumber?.trim() || undefined,
        p_notes: params.notes?.trim() || undefined,
      };

      const { data, error } = await supabase.rpc(
        'submit_student_payment_proof',
        rpcPayload
      );
      recordRoundTrip(traceLabel, 1);

      if (error) throw error;
      if (!data?.success) {
        throw new Error(data?.error || 'Failed to submit payment proof.');
      }

      await Promise.all([
        invalidatePrefix(BILLING_CACHE_PREFIX),
        invalidatePrefix('dashboard:student:'),
      ]);
      return ok(null);
    } catch (err) {
      return fail(err, 'Could not send payment report.');
    } finally {
      endTrace(traceLabel);
    }
  })();

  inFlightPaymentProofs.set(flightKey, run);
  try {
    return await run;
  } finally {
    inFlightPaymentProofs.delete(flightKey);
  }
}

export interface WithdrawStudentPaymentProofParams {
  reportId: string;
  screenshotUrl?: string | null;
}

/**
 * Lets a resident withdraw their own pending payment proof before owner approval
 * and best-effort deletes the uploaded screenshot from `payment-proofs` storage.
 */
export async function withdrawStudentPaymentProof(
  params: WithdrawStudentPaymentProofParams
): Promise<ServiceResult<{ message: string }>> {
  const traceLabel = `billing:rpc:withdraw_student_payment_proof:${params.reportId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc(
      'withdraw_student_payment_proof',
      {
        p_report_id: params.reportId,
      }
    );
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Could not withdraw payment proof.');
    }

    const storagePath = extractPaymentProofStoragePath(
      (typeof data.screenshot_url === 'string' ? data.screenshot_url : null) ??
        params.screenshotUrl
    );
    if (storagePath && supabase.storage?.from) {
      try {
        await supabase.storage.from('payment-proofs').remove([storagePath]);
      } catch {
        // Non-fatal: proof withdrawal already succeeded
      }
    }

    await Promise.all([
      invalidatePrefix(BILLING_CACHE_PREFIX),
      invalidatePrefix('dashboard:student:'),
    ]);
    return ok({ message: data.message || 'Payment proof withdrawn.' });
  } catch (err) {
    return fail(err, 'Could not withdraw payment proof.');
  } finally {
    endTrace(traceLabel);
  }
}

export interface ReverseChargePaymentsParams {
  chargeId: string;
  reason: string;
}

export interface CancelUnpaidChargeParams {
  chargeId: string;
  reason: string;
}

export async function reverseChargePayments(
  params: ReverseChargePaymentsParams
): Promise<ServiceResult<{ message: string }>> {
  const traceLabel = `billing:reverse:${params.chargeId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc('reverse_charge_payments', {
      p_charge_id: params.chargeId,
      p_reason: params.reason.trim(),
    });
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Could not reverse payment.');
    }

    await Promise.all([
      invalidatePrefix(BILLING_CACHE_PREFIX),
      invalidatePrefix('dashboard:'),
      invalidatePrefix('residents:'),
    ]);
    return ok({ message: data.message || 'Payment reversed.' });
  } catch (err) {
    return fail(err, 'Could not reverse payment.');
  } finally {
    endTrace(traceLabel);
  }
}

export async function cancelUnpaidCharge(
  params: CancelUnpaidChargeParams
): Promise<ServiceResult<{ message: string }>> {
  const traceLabel = `billing:cancel:${params.chargeId}`;
  startTrace(traceLabel);
  try {
    const { data, error } = await supabase.rpc('cancel_unpaid_charge', {
      p_charge_id: params.chargeId,
      p_reason: params.reason.trim(),
    });
    recordRoundTrip(traceLabel, 1);

    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.error || 'Could not cancel bill.');
    }

    await Promise.all([
      invalidatePrefix(BILLING_CACHE_PREFIX),
      invalidatePrefix('dashboard:'),
      invalidatePrefix('residents:'),
    ]);
    return ok({ message: data.message || 'Unpaid bill cancelled.' });
  } catch (err) {
    return fail(err, 'Could not cancel bill.');
  } finally {
    endTrace(traceLabel);
  }
}

export interface PropertyChargesPageParams {
  propertyId: string;
  billingMonth?: string;
  limit?: number;
  offset?: number;
}

export interface PropertyChargeRow {
  id: string;
  resident_id: string;
  category: string;
  description: string | null;
  amount_paise: number;
  status: string;
  billing_month: string;
  due_date: string | null;
  created_at: string;
}

export interface PropertyChargesPageResult {
  items: PropertyChargeRow[];
  total: number;
  hasMore: boolean;
  nextOffset: number;
}

const DEFAULT_CHARGES_PAGE_SIZE = 50;
const MAX_CHARGES_PAGE_SIZE = 100;

/**
 * Paginated property charges fetcher using PostgREST `.range()` for high-volume billing periods.
 */
export async function fetchPropertyChargesPage(
  params: PropertyChargesPageParams
): Promise<ServiceResult<PropertyChargesPageResult>> {
  const limit = Math.min(
    MAX_CHARGES_PAGE_SIZE,
    Math.max(1, params.limit ?? DEFAULT_CHARGES_PAGE_SIZE)
  );
  const offset = Math.max(0, params.offset ?? 0);
  const from = offset;
  const to = offset + limit - 1;

  try {
    let query = supabase
      .from('charges')
      .select(
        'id, resident_id, category, description, amount_paise, status, billing_month, due_date, created_at',
        { count: 'exact' }
      )
      .eq('property_id', params.propertyId);

    if (params.billingMonth) {
      query = query.eq('billing_month', params.billingMonth);
    }

    const { data, error, count } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      return fail(error, 'Could not load property charges.');
    }

    const items = (data as PropertyChargeRow[]) ?? [];
    const total = count ?? offset + items.length;
    const nextOffset = offset + items.length;
    return ok({
      items,
      total,
      hasMore: nextOffset < total,
      nextOffset,
    });
  } catch (err) {
    return fail(err, 'Could not load property charges.');
  }
}
