import AsyncStorage from '@react-native-async-storage/async-storage';

import { recordRoundTrip } from '@/lib/perf-monitor';
import { supabase } from '@/lib/supabase';
import type { PropertyGenderType, ResidentGender } from '@/lib/ux-utils';

export const RESIDENTS_CACHE_PREFIX = 'residents:';
const STORAGE_ROOMS_PREFIX = '@pgwala_rooms:';
const STORAGE_RESIDENT_BED_PREFIX = '@pgwala_resident_meta:';

export interface RoomDefinition {
  id?: string;
  property_id: string;
  room_number: string;
  total_beds: number;
  gender_type: PropertyGenderType;
  is_ac?: boolean;
}

export interface BedSlot {
  bedLabel: string;
  isFree: boolean;
  occupiedBy?: {
    id: string;
    fullName: string;
  } | null;
}

export interface RoomWithOccupancy {
  roomNumber: string;
  totalBeds: number;
  freeBeds: number;
  occupiedBeds: number;
  genderType: PropertyGenderType;
  isGenderAllowed: boolean;
  isAc: boolean;
  beds: BedSlot[];
}

export interface ResidentDirectoryItem {
  id: string;
  propertyId: string;
  fullName: string;
  roomNumber: string;
  bedLabel: string | null;
  phoneNumber: string | null;
  gender: ResidentGender | null;
  joiningDate: string | null;
  monthlyRentPaise: number;
  depositPaise: number;
  isActive: boolean;
  updatedAt: string | null;
  gateStatus: 'IN' | 'OUT';
  lastGateEventTime: string | null;
  pendingDuesPaise: number;
}

export interface ResidentChargeSummary {
  id: string;
  category: string;
  amount_paise: number;
  status: string;
  billing_period_start: string;
  due_date: string | null;
}

export interface ResidentMovementItem {
  id: string;
  direction: 'IN' | 'OUT';
  event_time: string;
  purpose: string | null;
  expected_return_time: string | null;
  expected_return_date?: string | null;
  food_required: boolean | null;
  note: string | null;
}

export interface ResidentComplaintItem {
  id: string;
  category: string;
  priority: string;
  status: string;
  title: string;
  description: string;
  created_at: string;
  resolution_notes: string | null;
}

export interface ResidentProfileData {
  id: string;
  propertyId: string;
  propertyName: string;
  propertyGender: PropertyGenderType;
  profileId: string | null;
  fullName: string;
  roomNumber: string;
  bedLabel: string | null;
  phoneNumber: string | null;
  gender: ResidentGender | null;
  joiningDate: string | null;
  leftAt: string | null;
  monthlyRentPaise: number;
  depositPaise: number;
  emergencyContact: string | null;
  notes: string | null;
  isActive: boolean;
  updatedAt: string | null;
  currentMonthDuesStatus: 'paid' | 'unpaid' | 'not_generated';
  pendingDuesPaise: number;
  recentCharges: ResidentChargeSummary[];
  gateStatus: 'IN' | 'OUT';
  lastGateEventTime: string | null;
  lastSevenDaysLogs: ResidentMovementItem[];
  openComplaintsCount: number;
  resolvedComplaintsCount: number;
  recentComplaints: ResidentComplaintItem[];
  dinnerRegisteredToday: boolean;
  dinnerStatusLabel: string;
}

export interface ResidentUpdatePatch {
  full_name?: string;
  room_number?: string;
  bed_label?: string | null;
  phone_number?: string | null;
  gender?: ResidentGender | null;
  joining_date?: string | null;
  monthly_rent_paise?: number;
  deposit_paise?: number;
  emergency_contact?: string | null;
  notes?: string | null;
}

export type UpdateResidentLockResult =
  | { status: 'saved'; updatedAt: string | null }
  | { status: 'stale'; message: string }
  | { status: 'bed_taken'; message: string }
  | { status: 'gender_mismatch'; message: string };

export interface LocalResidentMeta {
  bed_label?: string | null;
  gender?: ResidentGender | null;
  joining_date?: string | null;
  deposit_paise?: number;
  emergency_contact?: string | null;
  notes?: string | null;
}

export interface RawResidentRow {
  id: string;
  property_id: string;
  profile_id?: string | null;
  full_name: string;
  room_number: string;
  bed_label?: string | null;
  phone_number: string | null;
  gender?: ResidentGender | null;
  joining_date?: string | null;
  left_at?: string | null;
  monthly_rent_paise?: number | null;
  deposit_paise?: number | null;
  emergency_contact?: string | null;
  notes?: string | null;
  is_active: boolean;
  updated_at?: string | null;
  created_at?: string | null;
  meal_opt_in?: boolean | null;
}

export interface ResidentsPageParams {
  propertyId: string;
  limit?: number;
  offset?: number;
  activeOnly?: boolean;
}

export interface ResidentsPageResult {
  items: RawResidentRow[];
  total: number;
  hasMore: boolean;
  nextOffset: number;
}

export function isMissingSchemaError(
  err: { code?: string; message?: string } | null
): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === '42703' ||
    err.code === '42501' ||
    err.code === 'PGRST204' ||
    err.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('column') ||
    msg.includes('permission denied') ||
    msg.includes('schema cache') ||
    msg.includes('could not find the table')
  );
}

export function isUniqueViolation(
  err: { code?: string; message?: string } | null
): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '23505' ||
    msg.includes('duplicate key') ||
    msg.includes('unique constraint')
  );
}

export function directoryCacheKey(propertyId: string): string {
  return `residents:directory:${propertyId}`;
}

export async function readLocalRooms(propertyId: string): Promise<RoomDefinition[]> {
  try {
    const raw = await AsyncStorage.getItem(`${STORAGE_ROOMS_PREFIX}${propertyId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RoomDefinition[]) : [];
  } catch {
    return [];
  }
}

export async function writeLocalRooms(
  propertyId: string,
  rooms: RoomDefinition[]
): Promise<void> {
  try {
    await AsyncStorage.setItem(
      `${STORAGE_ROOMS_PREFIX}${propertyId}`,
      JSON.stringify(rooms)
    );
  } catch {
    // Non-fatal
  }
}

export async function readLocalResidentMeta(
  residentId: string
): Promise<LocalResidentMeta | null> {
  try {
    const raw = await AsyncStorage.getItem(
      `${STORAGE_RESIDENT_BED_PREFIX}${residentId}`
    );
    if (!raw) return null;
    return JSON.parse(raw) as LocalResidentMeta;
  } catch {
    return null;
  }
}

export async function readLocalResidentMetaBatch(
  residentIds: string[]
): Promise<Map<string, LocalResidentMeta>> {
  const result = new Map<string, LocalResidentMeta>();
  if (residentIds.length === 0) return result;
  try {
    const keys = residentIds.map((id) => `${STORAGE_RESIDENT_BED_PREFIX}${id}`);
    const entries = await AsyncStorage.multiGet(keys);
    for (let i = 0; i < entries.length; i += 1) {
      const raw = entries[i]?.[1];
      if (!raw) continue;
      try {
        result.set(residentIds[i], JSON.parse(raw) as LocalResidentMeta);
      } catch {
        // Ignore corrupt entry
      }
    }
  } catch {
    // Non-fatal fallback read
  }
  return result;
}

export async function writeLocalResidentMeta(
  residentId: string,
  meta: LocalResidentMeta
): Promise<void> {
  try {
    const prev = (await readLocalResidentMeta(residentId)) ?? {};
    await AsyncStorage.setItem(
      `${STORAGE_RESIDENT_BED_PREFIX}${residentId}`,
      JSON.stringify({ ...prev, ...meta })
    );
  } catch {
    // Non-fatal
  }
}

export async function fetchActiveResidentsRaw(
  propertyId: string,
  traceLabel: string
): Promise<RawResidentRow[]> {
  const richRes = await supabase
    .from('residents')
    .select(
      'id, property_id, profile_id, full_name, room_number, bed_label, phone_number, gender, joining_date, monthly_rent_paise, deposit_paise, emergency_contact, notes, is_active, updated_at, created_at'
    )
    .eq('property_id', propertyId)
    .eq('is_active', true)
    .order('room_number', { ascending: true });
  recordRoundTrip(traceLabel, 1);

  if (!richRes.error) {
    return (richRes.data as RawResidentRow[]) ?? [];
  }

  if (!isMissingSchemaError(richRes.error)) {
    throw richRes.error;
  }

  const basicRes = await supabase
    .from('residents')
    .select(
      'id, property_id, profile_id, full_name, room_number, phone_number, monthly_rent_paise, is_active, created_at'
    )
    .eq('property_id', propertyId)
    .eq('is_active', true)
    .order('room_number', { ascending: true });
  recordRoundTrip(traceLabel, 1);

  if (basicRes.error) throw basicRes.error;
  return (basicRes.data as RawResidentRow[]) ?? [];
}
