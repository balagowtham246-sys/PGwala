import AsyncStorage from '@react-native-async-storage/async-storage';

import { enqueueOfflineMutation } from '@/lib/offline-queue';
import { endTrace, recordRoundTrip, startTrace } from '@/lib/perf-monitor';
import { invalidatePrefix, setCached } from '@/lib/query-cache';
import {
  getChatLastSeenStorageKey,
  hasUnreadChatMessage,
} from '@/lib/resident-home-utils';
import {
  fail,
  isLikelyNetworkError,
  ok,
  ServiceResult,
} from '@/lib/service-result';
import { supabase } from '@/lib/supabase';
import type { GateMovementOfflinePayload } from '@/services/offline-executors';

import {
  createEmptyResidentMenus,
  MealType,
  RecordMovementOutcome,
  RecordStudentMovementInput,
  ResidentAccommodationInfo,
  ResidentFoodMenu,
  ResidentMovementRecord,
  studentDashboardCacheKey,
  StudentDashboardData,
  toLocalIsoDate,
} from './dashboard.types';

function isMissingColumnError(
  err: { code?: string; message?: string } | null
): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    err.code === '42501' ||
    msg.includes('does not exist') ||
    msg.includes('column') ||
    msg.includes('permission denied')
  );
}

/**
 * Safely resolves PG curfew time (with `@pgwala_property_meta:<propertyId>` fallback)
 * and owner contact details without breaking if schema columns or RLS restrict reads.
 */
export async function fetchPropertyCurfewAndOwner(
  propertyId: string,
  initialOwnerId?: string | null,
  initialCurfew?: string | null
): Promise<{
  curfew_time: string | null;
  owner_phone: string | null;
  owner_name: string | null;
}> {
  let dbCurfew: string | null =
    typeof initialCurfew === 'string' && initialCurfew.trim()
      ? initialCurfew.trim()
      : null;
  let ownerId: string | null = initialOwnerId ?? null;
  let ownerName: string | null = null;
  let ownerPhone: string | null = null;
  let localMeta: { curfew_time?: string | null; prefer_local?: boolean } | null =
    null;

  try {
    const rawMeta = await AsyncStorage.getItem(
      `@pgwala_property_meta:${propertyId}`
    );
    if (rawMeta) {
      const parsed = JSON.parse(rawMeta);
      if (parsed && typeof parsed === 'object') {
        localMeta = parsed as {
          curfew_time?: string | null;
          prefer_local?: boolean;
        };
      }
    }
  } catch {
    // Non-fatal local meta fallback
  }

  try {
    const propRes = await supabase
      .from('properties')
      .select('owner_id, curfew_time')
      .eq('id', propertyId)
      .maybeSingle();

    if (propRes && !propRes.error && propRes.data) {
      const row = propRes.data as {
        owner_id?: string | null;
        curfew_time?: string | null;
      };
      if (row.owner_id) ownerId = row.owner_id;
      if (typeof row.curfew_time === 'string' && row.curfew_time.trim()) {
        dbCurfew = row.curfew_time.trim();
      }
    } else if (propRes?.error && !ownerId) {
      const basicPropRes = await supabase
        .from('properties')
        .select('owner_id')
        .eq('id', propertyId)
        .maybeSingle();
      if (basicPropRes && !basicPropRes.error && basicPropRes.data) {
        const row = basicPropRes.data as { owner_id?: string | null };
        if (row.owner_id) ownerId = row.owner_id;
      }
    }
  } catch {
    // Non-fatal: e.g. when properties table is mocked or restricted
  }

  if (ownerId) {
    try {
      const ownerRes = await supabase
        .from('profiles')
        .select('full_name, phone_number')
        .eq('id', ownerId)
        .maybeSingle();
      if (ownerRes && !ownerRes.error && ownerRes.data) {
        const ownerRow = ownerRes.data as {
          full_name?: string | null;
          phone_number?: string | null;
        };
        ownerName = ownerRow.full_name ?? null;
        ownerPhone = ownerRow.phone_number ?? null;
      }
    } catch {
      // Non-fatal: e.g. when profiles table is mocked or restricted
    }
  }

  const localCurfew =
    typeof localMeta?.curfew_time === 'string' && localMeta.curfew_time.trim()
      ? localMeta.curfew_time.trim()
      : null;

  const resolvedCurfew = localMeta?.prefer_local
    ? localCurfew
    : (dbCurfew ?? localCurfew);

  return {
    curfew_time: resolvedCurfew,
    owner_phone: ownerPhone,
    owner_name: ownerName,
  };
}

const MEAL_TIME_STORAGE_PREFIX = '@pgwala_meal_time:';
const MEAL_SLOTS: MealType[] = ['breakfast', 'lunch', 'dinner'];

async function readLocalMealTimeSafe(
  propertyId: string,
  dateIso: string,
  mealType: MealType
): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(
      `${MEAL_TIME_STORAGE_PREFIX}${propertyId}:${dateIso}:${mealType}`
    );
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('{') || trimmed.startsWith('"')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (typeof parsed === 'string') return parsed.trim() || null;
        if (parsed && typeof parsed === 'object') {
          const obj = parsed as {
            meal_time?: unknown;
            mealTime?: unknown;
            value?: unknown;
          };
          const val = obj.meal_time ?? obj.mealTime ?? obj.value;
          return typeof val === 'string' && val.trim() ? val.trim() : null;
        }
      } catch {
        // Fallback to plain trimmed string
      }
    }
    return trimmed;
  } catch {
    return null;
  }
}

async function fetchTodayMealTimesSafe(
  propertyId: string,
  dateIso: string
): Promise<Partial<Record<MealType, string>>> {
  const merged: Partial<Record<MealType, string>> = {};
  try {
    const res = await supabase
      .from('food_menus')
      .select('meal_type, meal_time')
      .eq('property_id', propertyId)
      .eq('menu_date', dateIso)
      .eq('is_published', true);
    if (res && !res.error && Array.isArray(res.data)) {
      for (const row of res.data as {
        meal_type?: string | null;
        meal_time?: string | null;
      }[]) {
        const mt = row.meal_type;
        const time =
          typeof row.meal_time === 'string' ? row.meal_time.trim() : '';
        if ((mt === 'breakfast' || mt === 'lunch' || mt === 'dinner') && time) {
          merged[mt] = time;
        }
      }
    }
  } catch {
    // Non-fatal
  }

  const localResults = await Promise.all(
    MEAL_SLOTS.map(async (slot) => {
      if (merged[slot]) return [slot, merged[slot]] as const;
      const local = await readLocalMealTimeSafe(propertyId, dateIso, slot);
      return [slot, local] as const;
    })
  );
  for (const [slot, val] of localResults) {
    if (val && !merged[slot]) {
      merged[slot] = val;
    }
  }
  return merged;
}

export async function fetchStudentDashboard(
  userId: string,
  options?: { dateIso?: string; residentId?: string }
): Promise<ServiceResult<StudentDashboardData>> {
  const todayIso = options?.dateIso ?? toLocalIsoDate();
  const previewResidentId = options?.residentId?.trim() || null;
  const cacheIdentity = previewResidentId
    ? `preview:${previewResidentId}`
    : userId;
  const traceLabel = studentDashboardCacheKey(cacheIdentity);
  startTrace(traceLabel);

  try {
    const resQuery = supabase
      .from('residents')
      .select(`
        id,
        property_id,
        profile_id,
        full_name,
        room_number,
        phone_number,
        is_active,
        property:properties (
          id,
          name,
          address
        )
      `)
      .eq('is_active', true);

    const { data: resData, error: resError } = await (previewResidentId
      ? resQuery.eq('id', previewResidentId)
      : resQuery.eq('profile_id', userId)
    ).maybeSingle();
    recordRoundTrip(traceLabel, 1);

    if (resError) throw resError;

    if (!resData) {
      return ok({
        resident: null,
        menus: createEmptyResidentMenus(),
        pendingDuesPaise: null,
        latestMovement: null,
        hasUnreadChat: false,
      });
    }

    const rawProperty = Array.isArray(resData.property)
      ? resData.property[0]
      : resData.property;
    const propertyObj = (rawProperty ??
      null) as ResidentAccommodationInfo['property'];

    const residentInfo: ResidentAccommodationInfo = {
      id: resData.id,
      property_id: resData.property_id,
      profile_id: resData.profile_id,
      full_name: resData.full_name,
      room_number: resData.room_number,
      phone_number: resData.phone_number,
      is_active: resData.is_active,
      property: propertyObj,
    };

    const resolvedMenus = createEmptyResidentMenus();

    const fetchPendingReportsSafe = async () => {
      try {
        return await supabase
          .from('student_payment_reports')
          .select('charge_id')
          .eq('resident_id', residentInfo.id)
          .eq('status', 'pending');
      } catch {
        return { data: null, error: null };
      }
    };

    const [
      summaryRes,
      chargesRes,
      pendingReportsRes,
      latestChatRes,
      lastSeenIso,
      propertyMeta,
      todayMealTimes,
    ] = await Promise.all([
      previewResidentId
        ? Promise.resolve({ data: null, error: { message: 'preview-skip' } })
        : supabase.rpc('get_student_dashboard_summary', {
            p_property_id: residentInfo.property_id,
            p_resident_id: residentInfo.id,
            p_date: todayIso,
          }),
      supabase
        .from('charges')
        .select('id, category, amount_paise')
        .eq('resident_id', residentInfo.id)
        .eq('status', 'outstanding'),
      fetchPendingReportsSafe(),
      supabase
        .from('property_chat_messages')
        .select('created_at, resident_id')
        .eq('property_id', residentInfo.property_id)
        .neq('resident_id', residentInfo.id)
        .eq('is_deleted', false)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      AsyncStorage.getItem(getChatLastSeenStorageKey(residentInfo.property_id)),
      fetchPropertyCurfewAndOwner(
        residentInfo.property_id,
        propertyObj?.owner_id ?? null,
        propertyObj?.curfew_time ?? null
      ),
      fetchTodayMealTimesSafe(residentInfo.property_id, todayIso),
    ]);
    recordRoundTrip(traceLabel, 3);

    residentInfo.curfew_time = propertyMeta.curfew_time;
    residentInfo.owner_phone = propertyMeta.owner_phone;
    residentInfo.owner_name = propertyMeta.owner_name;

    const pendingChargeIds = new Set<string>(
      (!pendingReportsRes.error && pendingReportsRes.data
        ? (pendingReportsRes.data as { charge_id?: string | null }[])
        : []
      )
        .map((r) => r.charge_id)
        .filter((id): id is string => Boolean(id))
    );

    let pendingDuesPaise: number | null = null;
    let pendingRentPaise: number | null = null;
    let pendingEbPaise: number | null = null;
    let pendingReviewPaise: number | null = null;
    if (!chargesRes.error && chargesRes.data) {
      let totalDue = 0;
      let totalRentDue = 0;
      let totalEbDue = 0;
      let totalReview = 0;
      for (const ch of chargesRes.data as {
        id?: string;
        category?: string | null;
        amount_paise?: number;
      }[]) {
        const amt = ch.amount_paise || 0;
        if (ch.id && pendingChargeIds.has(ch.id)) {
          totalReview += amt;
        } else {
          totalDue += amt;
          if (ch.category === 'electricity') {
            totalEbDue += amt;
          } else if (ch.category === 'rent') {
            totalRentDue += amt;
          }
        }
      }
      pendingDuesPaise = totalDue;
      pendingRentPaise = totalRentDue;
      pendingEbPaise = totalEbDue;
      pendingReviewPaise = totalReview;
    } else if (chargesRes.error) {
      console.warn(
        '[ResidentDashboard] Dues fetch error:',
        chargesRes.error.message
      );
    }

    const hasUnreadChat = hasUnreadChatMessage(
      latestChatRes.data?.created_at,
      lastSeenIso
    );

    let latestGateRecord: ResidentMovementRecord | null = null;
    let currentMonthBillGenerated: boolean | undefined =
      (pendingDuesPaise !== null && pendingDuesPaise > 0) ||
      (pendingReviewPaise !== null && pendingReviewPaise > 0)
        ? true
        : undefined;

    if (!summaryRes.error && summaryRes.data?.success) {
      if (typeof summaryRes.data.currentMonthBillGenerated === 'boolean') {
        currentMonthBillGenerated = summaryRes.data.currentMonthBillGenerated;
      }
      const publishedMenus = (summaryRes.data.publishedMenus ??
        []) as ResidentFoodMenu[];
      for (const item of publishedMenus) {
        if (['breakfast', 'lunch', 'dinner'].includes(item.meal_type)) {
          resolvedMenus[item.meal_type] = item;
        }
      }

      const gateStatus = summaryRes.data.gateStatus;
      if (gateStatus?.eventTime) {
        latestGateRecord = {
          id: 'summary-latest',
          direction: gateStatus.direction,
          event_time: gateStatus.eventTime,
          purpose: gateStatus.purpose ?? null,
          expected_return_time: gateStatus.expectedReturnTime ?? null,
          expected_return_date: gateStatus.expectedReturnDate ?? null,
          food_required: Boolean(gateStatus.foodRequired ?? true),
          note: null,
        };
      }
    } else {
      const fetchMenusFallback = async () => {
        const richMenuRes = await supabase
          .from('food_menus')
          .select('id, meal_type, items, notes, is_published, meal_time')
          .eq('property_id', residentInfo.property_id)
          .eq('menu_date', todayIso)
          .eq('is_published', true);
        if (richMenuRes.error && isMissingColumnError(richMenuRes.error)) {
          return supabase
            .from('food_menus')
            .select('id, meal_type, items, notes, is_published')
            .eq('property_id', residentInfo.property_id)
            .eq('menu_date', todayIso)
            .eq('is_published', true);
        }
        return richMenuRes;
      };

      const [menuRes, movementRes] = await Promise.all([
        fetchMenusFallback(),
        supabase
          .from('movement_logs')
          .select(
            'id, direction, event_time, purpose, expected_return_time, expected_return_date, food_required, note'
          )
          .eq('resident_id', residentInfo.id)
          .order('event_time', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      recordRoundTrip(traceLabel, 2);

      if (menuRes.error) {
        console.warn(
          '[ResidentDashboard] Could not fetch food menus:',
          menuRes.error.message
        );
      } else if (menuRes.data) {
        for (const item of menuRes.data as ResidentFoodMenu[]) {
          if (['breakfast', 'lunch', 'dinner'].includes(item.meal_type)) {
            resolvedMenus[item.meal_type] = item;
          }
        }
      }

      if (movementRes.error) {
        console.warn(
          '[ResidentDashboard] Error fetching movement log:',
          movementRes.error.message
        );
      } else {
        latestGateRecord = (movementRes.data as ResidentMovementRecord) || null;
      }
    }

    for (const slot of MEAL_SLOTS) {
      const menuItem = resolvedMenus[slot];
      if (menuItem && !menuItem.meal_time && todayMealTimes[slot]) {
        resolvedMenus[slot] = { ...menuItem, meal_time: todayMealTimes[slot] };
      }
    }

    if (currentMonthBillGenerated === undefined) {
      try {
        const currentMonthStartIso = `${todayIso.slice(0, 7)}-01`;
        const monthBillCheck = await supabase
          .from('charges')
          .select('id')
          .eq('resident_id', residentInfo.id)
          .eq('billing_period_start', currentMonthStartIso)
          .limit(1);
        if (!monthBillCheck.error && Array.isArray(monthBillCheck.data)) {
          currentMonthBillGenerated = monthBillCheck.data.length > 0;
        }
      } catch {
        // Non-fatal fallback
      }
    }

    const dashboardData: StudentDashboardData = {
      resident: residentInfo,
      menus: resolvedMenus,
      pendingDuesPaise,
      pendingRentPaise,
      pendingEbPaise,
      pendingReviewPaise,
      currentMonthBillGenerated,
      latestMovement: latestGateRecord,
      hasUnreadChat,
    };

    await setCached(studentDashboardCacheKey(cacheIdentity), dashboardData);
    return ok(dashboardData);
  } catch (err: unknown) {
    return fail(err, 'Failed to load resident data.');
  } finally {
    endTrace(traceLabel);
  }
}

const inFlightGateMovements = new Map<
  string,
  Promise<ServiceResult<RecordMovementOutcome>>
>();

export async function recordStudentMovement(
  input: RecordStudentMovementInput
): Promise<ServiceResult<RecordMovementOutcome>> {
  const flightKey = `${input.userId || 'anon'}:${input.direction}`;
  const existingFlight = inFlightGateMovements.get(flightKey);
  if (existingFlight) {
    return existingFlight;
  }

  const run = (async (): Promise<ServiceResult<RecordMovementOutcome>> => {
    const traceLabel = `mutation:gate_movement:${input.direction}`;
    startTrace(traceLabel);

    try {
      const isMultiDayLeave =
        input.direction === 'OUT' && Boolean(input.expectedReturnDate?.trim());
      const effectiveFoodRequired = isMultiDayLeave
        ? false
        : input.foodRequired;

      const { data, error } = await supabase.rpc('record_student_movement', {
        p_direction: input.direction,
        ...(input.purpose !== undefined ? { p_purpose: input.purpose } : {}),
        ...(input.expectedReturnTime !== undefined
          ? { p_expected_return_time: input.expectedReturnTime }
          : {}),
        ...(effectiveFoodRequired !== undefined
          ? { p_food_required: effectiveFoodRequired }
          : {}),
        ...(input.note !== undefined ? { p_note: input.note } : {}),
        ...(input.expectedReturnDate !== undefined
          ? { p_expected_return_date: input.expectedReturnDate }
          : {}),
      });
      recordRoundTrip(traceLabel, 1);

      if (error) throw error;
      if (!data?.success) {
        throw new Error(data?.error || 'Failed to update attendance.');
      }

      await invalidatePrefix(
        input.userId
          ? studentDashboardCacheKey(input.userId)
          : 'dashboard:student:'
      );
      return ok({ queued: false });
    } catch (err: unknown) {
      if (isLikelyNetworkError(err)) {
        const isMultiDayLeave =
          input.direction === 'OUT' &&
          Boolean(input.expectedReturnDate?.trim());
        const effectiveFoodRequired = isMultiDayLeave
          ? false
          : input.foodRequired;
        const payload: GateMovementOfflinePayload & Record<string, unknown> = {
          p_direction: input.direction,
          ...(input.purpose !== undefined ? { p_purpose: input.purpose } : {}),
          ...(input.expectedReturnTime !== undefined
            ? { p_expected_return_time: input.expectedReturnTime }
            : {}),
          ...(effectiveFoodRequired !== undefined
            ? { p_food_required: effectiveFoodRequired }
            : {}),
          ...(input.note !== undefined ? { p_note: input.note } : {}),
          ...(input.expectedReturnDate !== undefined
            ? { p_expected_return_date: input.expectedReturnDate }
            : {}),
        };
        const key =
          input.idempotencyKey?.trim() ||
          `gate-${input.direction}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        await enqueueOfflineMutation('gate_movement_log', payload, key);
        return ok({ queued: true });
      }
      return fail(err, 'Failed to update attendance.');
    } finally {
      endTrace(traceLabel);
    }
  })();

  inFlightGateMovements.set(flightKey, run);
  try {
    return await run;
  } finally {
    inFlightGateMovements.delete(flightKey);
  }
}
