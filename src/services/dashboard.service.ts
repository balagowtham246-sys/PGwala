/**
 * Dashboard Service Facade
 *
 * Re-exports types, cache helpers, owner dashboard queries/WM controls,
 * and student dashboard queries/movement logging from `src/services/dashboard/`.
 */
export type {
  DashboardWmUnit,
  MealType,
  OwnerActivityItem,
  OwnerDashboardData,
  OwnerDashboardStats,
  OwnerFoodMenuRecord,
  OwnerWmSummary,
  RecordMovementOutcome,
  RecordStudentMovementInput,
  ResidentAccommodationInfo,
  ResidentFoodMenu,
  ResidentMovementRecord,
  StudentDashboardData,
} from './dashboard/dashboard.types';

export {
  createEmptyOwnerMenus,
  createEmptyResidentMenus,
  getCachedOwnerDashboard,
  getCachedStudentDashboard,
  ownerDashboardCacheKey,
  studentDashboardCacheKey,
  toLocalIsoDate,
  wmNamesStorageKey,
  wmOutOfOrderStorageKey,
} from './dashboard/dashboard.types';

export {
  fetchMovementAlertResident,
  fetchOwnerDashboard,
  releaseWashingMachineUnit,
  setWashingMachineOutOfOrder,
} from './dashboard/owner-dashboard.service';

export {
  fetchPropertyCurfewAndOwner,
  fetchStudentDashboard,
  recordStudentMovement,
} from './dashboard/student-dashboard.service';
