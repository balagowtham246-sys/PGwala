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

export interface PreResolvedStudentContext {
  residentId: string;
  residentName: string;
  roomNumber: string;
  propertyId: string;
  propertyName: string;
  ownerUpiId?: string | null;
  ownerUpiPayeeName?: string | null;
}

export interface WithdrawStudentPaymentProofParams {
  reportId: string;
  screenshotUrl?: string | null;
}

export interface ReverseChargePaymentsParams {
  chargeId: string;
  reason: string;
}

export interface CancelUnpaidChargeParams {
  chargeId: string;
  reason: string;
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

// Internal raw DB / RPC payload shapes shared across billing sub-modules

export interface RawChargeRow {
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

export interface RawOwnerReportRow {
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

export interface RawStudentReportRow {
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

export interface RawPaymentAllocRow {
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

export interface RawOwnerResidentRow {
  id: string;
  full_name: string;
  room_number: string;
  phone_number: string | null;
  monthly_rent_paise: number | null;
  is_active: boolean;
  is_ac?: boolean | null;
}

export interface RawOwnerOptInRow {
  resident_id: string;
  is_enabled: boolean;
}

export interface RawWmPendingRequestRow {
  resident_id: string;
}

export interface RawOwnerBillingRpcResponse {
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

export interface RawStudentBillingRpcResponse {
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

export interface SettledPaymentInfo {
  id: string;
  receipt: string;
  date: string;
  method: string;
  paidPaise: number;
}
