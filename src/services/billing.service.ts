/**
 * Billing Service Facade
 *
 * Re-exports types, mappers, owner billing RPCs, and student billing operations
 * from focused sub-modules under `src/services/billing/`.
 */
export type {
  AllocateEbBillParams,
  BillingFilterTab,
  BillingMode,
  CancelUnpaidChargeParams,
  CombinedBillItem,
  ConfirmMonthlyPaymentParams,
  ConfirmMonthlyPaymentResult,
  GenerateMonthlyBillsParams,
  GenerateMonthlyBillsResult,
  GetOwnerBillingParams,
  OwnerBillingSnapshot,
  PaymentMethod,
  PendingPaymentReport,
  PreResolvedStudentContext,
  PropertyChargeRow,
  PropertyChargesPageParams,
  PropertyChargesPageResult,
  RecordPartialPaymentParams,
  RecordPartialPaymentResult,
  RejectedPaymentReport,
  RejectPaymentReportParams,
  ResidentEbBillItem,
  ResidentRentBillItem,
  ReverseChargePaymentsParams,
  ReviewPaymentItem,
  RoomResidentInfo,
  StudentBillCardItem,
  StudentBillingSnapshot,
  StudentPaymentReport,
  SubmitStudentPaymentProofParams,
  SwrReadOptions,
  ToggleWmBillingParams,
  UpdateResidentRentParams,
  WithdrawStudentPaymentProofParams,
} from './billing/billing.types';

export {
  BILLING_CACHE_PREFIX,
  extractPaymentProofStoragePath,
  resolvePaymentProofUrl,
} from './billing/billing.mappers';

export {
  allocateEbBill,
  cancelUnpaidCharge,
  confirmMonthlyPayment,
  fetchPropertyChargesPage,
  generateMonthlyBills,
  getOwnerBilling,
  recordPartialPayment,
  rejectStudentPaymentReport,
  reverseChargePayments,
  toggleResidentWmBilling,
  updateResidentRent,
} from './billing/owner-billing.service';

export {
  getStudentBilling,
  submitStudentPaymentProof,
  withdrawStudentPaymentProof,
} from './billing/student-billing.service';
