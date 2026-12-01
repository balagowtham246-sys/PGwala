import AsyncStorage from '@react-native-async-storage/async-storage';

import { getCached } from '@/lib/query-cache';

export type MealType = 'breakfast' | 'lunch' | 'dinner';

export interface OwnerActivityItem {
  id: string;
  residentId?: string;
  residentName: string;
  roomNumber: string;
  direction: 'IN' | 'OUT';
  purpose: string | null;
  time: string;
}

export interface OwnerFoodMenuRecord {
  id: string;
  meal_type: MealType;
  items: string;
  notes: string | null;
  is_published: boolean;
}

export interface DashboardWmUnit {
  id: string;
  property_id: string;
  machine_number: number;
  machine_name: string;
  is_active: boolean;
  status: 'free' | 'in_use' | 'out_of_order';
  current_resident_id: string | null;
  current_resident_name: string | null;
  current_resident_room: string | null;
  started_at: string | null;
  updated_at: string;
}

export interface OwnerDashboardStats {
  totalResidents: number;
  studentsInside: number;
  studentsOutside: number;
  openComplaintsCount: number;
  rentCollectedPaise: number;
  rentTotalPaise: number;
  pendingProofsCount: number;
  unpaidResidentsCount?: number;
}

export interface OwnerWmSummary {
  totalCount: number;
  inUseCount: number;
  freeCount: number;
  outOfOrderCount?: number;
}

export interface OwnerDashboardData {
  stats: OwnerDashboardStats;
  todayMenus: Record<MealType, OwnerFoodMenuRecord | null>;
  recentActivities: OwnerActivityItem[];
  wmSummary: OwnerWmSummary;
  wmUnits: DashboardWmUnit[];
}

export interface ResidentAccommodationInfo {
  id: string;
  property_id: string;
  profile_id: string;
  full_name: string;
  room_number: string;
  phone_number: string | null;
  is_active: boolean;
  curfew_time?: string | null;
  owner_phone?: string | null;
  owner_name?: string | null;
  property?: {
    id: string;
    name: string;
    address: string | null;
    owner_id?: string | null;
    curfew_time?: string | null;
  } | null;
}

export interface ResidentFoodMenu {
  id: string;
  meal_type: MealType;
  items: string;
  notes: string | null;
  is_published: boolean;
  meal_time?: string | null;
}

export interface ResidentMovementRecord {
  id: string;
  direction: 'IN' | 'OUT';
  event_time: string;
  purpose: string | null;
  expected_return_time: string | null;
  expected_return_date?: string | null;
  food_required: boolean;
  note: string | null;
}

export interface StudentDashboardData {
  resident: ResidentAccommodationInfo | null;
  menus: Record<MealType, ResidentFoodMenu | null>;
  pendingDuesPaise: number | null;
  pendingRentPaise?: number | null;
  pendingEbPaise?: number | null;
  pendingReviewPaise?: number | null;
  currentMonthBillGenerated?: boolean;
  latestMovement: ResidentMovementRecord | null;
  hasUnreadChat: boolean;
}

export interface RecordStudentMovementInput {
  direction: 'IN' | 'OUT';
  purpose?: string;
  expectedReturnTime?: string;
  expectedReturnDate?: string | null;
  foodRequired?: boolean;
  note?: string;
  userId?: string;
  idempotencyKey?: string;
}

export type RecordMovementOutcome = { queued: false } | { queued: true };

export function toLocalIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createEmptyOwnerMenus(): Record<
  MealType,
  OwnerFoodMenuRecord | null
> {
  return {
    breakfast: null,
    lunch: null,
    dinner: null,
  };
}

export function createEmptyResidentMenus(): Record<
  MealType,
  ResidentFoodMenu | null
> {
  return {
    breakfast: null,
    lunch: null,
    dinner: null,
  };
}

export function ownerDashboardCacheKey(propertyId: string): string {
  return `dashboard:owner:${propertyId}`;
}

export function studentDashboardCacheKey(userId: string): string {
  return `dashboard:student:${userId}`;
}

export async function getCachedOwnerDashboard(
  propertyId: string
): Promise<OwnerDashboardData | null> {
  return getCached<OwnerDashboardData>(ownerDashboardCacheKey(propertyId));
}

export async function getCachedStudentDashboard(
  userId: string
): Promise<StudentDashboardData | null> {
  return getCached<StudentDashboardData>(studentDashboardCacheKey(userId));
}

export function wmOutOfOrderStorageKey(propertyId: string): string {
  return `@pgwala_wm_out_of_order:${propertyId}`;
}

export function wmNamesStorageKey(propertyId: string): string {
  return `@pgwala_wm_names:${propertyId}`;
}

export async function readStorageRecord<T>(
  key: string
): Promise<Record<string, T>> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, T>)
      : {};
  } catch {
    return {};
  }
}

export async function writeWmOutOfOrderOverride(
  propertyId: string,
  machineId: string,
  outOfOrder: boolean
): Promise<void> {
  const key = wmOutOfOrderStorageKey(propertyId);
  try {
    const current = await readStorageRecord<boolean>(key);
    if (outOfOrder) {
      current[machineId] = true;
    } else {
      delete current[machineId];
    }
    if (Object.keys(current).length === 0) {
      await AsyncStorage.removeItem(key);
    } else {
      await AsyncStorage.setItem(key, JSON.stringify(current));
    }
  } catch {
    // Non-fatal fallback persistence
  }
}

export function isWmConstraintOrEnumError(
  err: { code?: string; message?: string } | null
): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '22P02' ||
    err.code === '23514' ||
    err.code === '42804' ||
    msg.includes('enum') ||
    msg.includes('constraint') ||
    msg.includes('out_of_order') ||
    msg.includes('invalid input')
  );
}

export async function applyWmLocalOverrides(
  propertyId: string,
  units: DashboardWmUnit[],
  fallbackSummary: OwnerWmSummary
): Promise<{ wmUnits: DashboardWmUnit[]; wmSummary: OwnerWmSummary }> {
  if (units.length === 0) {
    return {
      wmUnits: [],
      wmSummary: {
        totalCount: fallbackSummary.totalCount,
        inUseCount: fallbackSummary.inUseCount,
        freeCount: fallbackSummary.freeCount,
        outOfOrderCount: fallbackSummary.outOfOrderCount ?? 0,
      },
    };
  }

  const [outOfOrderMap, namesMap] = await Promise.all([
    readStorageRecord<boolean>(wmOutOfOrderStorageKey(propertyId)),
    readStorageRecord<string>(wmNamesStorageKey(propertyId)),
  ]);

  const mergedUnits: DashboardWmUnit[] = units.map((unit) => {
    const customName =
      namesMap[unit.id] ?? namesMap[String(unit.machine_number)];
    const resolvedName =
      typeof customName === 'string' && customName.trim().length > 0
        ? customName.trim()
        : unit.machine_name;

    const isOutOfOrder =
      unit.status === 'out_of_order' ||
      Boolean(
        outOfOrderMap[unit.id] ?? outOfOrderMap[String(unit.machine_number)]
      );

    if (isOutOfOrder) {
      return {
        ...unit,
        machine_name: resolvedName,
        status: 'out_of_order',
        current_resident_id: null,
        current_resident_name: null,
        current_resident_room: null,
        started_at: null,
      };
    }

    return {
      ...unit,
      machine_name: resolvedName,
    };
  });

  return {
    wmUnits: mergedUnits,
    wmSummary: {
      totalCount: mergedUnits.length,
      inUseCount: mergedUnits.filter((u) => u.status === 'in_use').length,
      freeCount: mergedUnits.filter((u) => u.status === 'free').length,
      outOfOrderCount: mergedUnits.filter((u) => u.status === 'out_of_order')
        .length,
    },
  };
}
