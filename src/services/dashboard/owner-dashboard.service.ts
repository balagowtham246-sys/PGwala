import { endTrace, recordRoundTrip, startTrace } from '@/lib/perf-monitor';
import { invalidatePrefix, setCached } from '@/lib/query-cache';
import {
  fail,
  isLikelyNetworkError,
  ok,
  ServiceResult,
} from '@/lib/service-result';
import { supabase } from '@/lib/supabase';
import { formatGateEventTimestamp } from '@/lib/ux-utils';

import {
  applyWmLocalOverrides,
  createEmptyOwnerMenus,
  DashboardWmUnit,
  isWmConstraintOrEnumError,
  OwnerActivityItem,
  OwnerDashboardData,
  ownerDashboardCacheKey,
  OwnerDashboardStats,
  OwnerFoodMenuRecord,
  OwnerWmSummary,
  toLocalIsoDate,
  writeWmOutOfOrderOverride,
} from './dashboard.types';

interface ResidentRecord {
  id: string;
  full_name: string;
  room_number: string;
  property_id: string;
  is_active: boolean;
}

interface MovementLogRecord {
  id: string;
  resident_id: string;
  property_id?: string;
  direction: 'IN' | 'OUT';
  event_time: string;
  note: string | null;
  purpose?: string | null;
  expected_return_time?: string | null;
  expected_return_date?: string | null;
  food_required?: boolean;
}

type RawRpcActivity = OwnerActivityItem & {
  resident_id?: string;
  eventTime?: string;
  event_time?: string;
};

async function fetchRecentMovementMapSafe(
  propertyId: string,
  limitCount: number
): Promise<
  Map<
    string,
    {
      resident_id: string;
      direction: 'IN' | 'OUT';
      purpose: string | null;
      event_time: string;
    }
  >
> {
  const byId = new Map<
    string,
    {
      resident_id: string;
      direction: 'IN' | 'OUT';
      purpose: string | null;
      event_time: string;
    }
  >();
  try {
    const res = await supabase
      .from('movement_logs')
      .select('id, resident_id, direction, purpose, event_time')
      .eq('property_id', propertyId)
      .order('event_time', { ascending: false })
      .limit(limitCount);

    if (res && !res.error && Array.isArray(res.data)) {
      for (const row of res.data as {
        id: string;
        resident_id: string;
        direction: 'IN' | 'OUT';
        purpose: string | null;
        event_time: string;
      }[]) {
        byId.set(row.id, {
          resident_id: row.resident_id,
          direction: row.direction,
          purpose: row.purpose ?? null,
          event_time: row.event_time,
        });
      }
    }
  } catch {
    // Non-fatal: e.g. when movement_logs is not mocked in unit tests
  }
  return byId;
}

export async function fetchOwnerDashboard(
  propertyId: string,
  options?: { dateIso?: string; monthStartIso?: string }
): Promise<ServiceResult<OwnerDashboardData>> {
  const todayIsoDate = options?.dateIso ?? toLocalIsoDate();
  const currentMonthStartIso =
    options?.monthStartIso ?? `${todayIsoDate.slice(0, 7)}-01`;
  const traceLabel = ownerDashboardCacheKey(propertyId);

  startTrace(traceLabel);
  try {
    const summaryResult = await supabase.rpc('get_owner_dashboard_summary', {
      p_property_id: propertyId,
      p_date: todayIsoDate,
    });
    recordRoundTrip(traceLabel, 1);

    const { data: summaryRpc, error: rpcError } = summaryResult;
    const rpcHasBillingStats =
      !rpcError &&
      summaryRpc?.success &&
      typeof summaryRpc.stats?.rentTotalPaise === 'number' &&
      typeof summaryRpc.stats?.pendingProofsCount === 'number';

    let rentCollectedPaise = rpcHasBillingStats
      ? (summaryRpc.stats.rentCollectedPaise ?? 0)
      : 0;
    let rentTotalPaise = rpcHasBillingStats
      ? (summaryRpc.stats.rentTotalPaise ?? 0)
      : 0;
    let unpaidResidentsCount = rpcHasBillingStats
      ? (summaryRpc.stats.unpaidResidentsCount ?? 0)
      : 0;
    let pendingProofsCount = rpcHasBillingStats
      ? (summaryRpc.stats.pendingProofsCount ?? 0)
      : 0;

    if (!rpcHasBillingStats) {
      const [chargesResult, pendingReportsResult] = await Promise.all([
        supabase
          .from('charges')
          .select('resident_id, amount_paise, status')
          .eq('property_id', propertyId)
          .eq('billing_period_start', currentMonthStartIso)
          .eq('category', 'rent'),
        supabase
          .from('student_payment_reports')
          .select(
            'id, charge_id, resident:residents!inner(is_active), charge:charges!inner(status, billing_period_start)',
            { count: 'exact' }
          )
          .eq('property_id', propertyId)
          .eq('status', 'pending'),
      ]);
      recordRoundTrip(traceLabel, 2);

      if (!chargesResult.error && chargesResult.data) {
        const unpaidResidentIds = new Set<string>();
        let fallbackUnpaidCount = 0;
        for (const ch of chargesResult.data as {
          resident_id?: string | null;
          amount_paise: number | null;
          status: string;
        }[]) {
          const amt = ch.amount_paise || 0;
          rentTotalPaise += amt;
          if (ch.status === 'paid' || ch.status === 'settled') {
            rentCollectedPaise += amt;
          } else if (ch.resident_id) {
            unpaidResidentIds.add(ch.resident_id);
          } else {
            fallbackUnpaidCount += 1;
          }
        }
        unpaidResidentsCount = unpaidResidentIds.size + fallbackUnpaidCount;
      }

      if (
        !pendingReportsResult.error &&
        Array.isArray(pendingReportsResult.data)
      ) {
        pendingProofsCount = (
          pendingReportsResult.data as {
            charge_id?: string | null;
            resident?:
              | { is_active?: boolean }
              | { is_active?: boolean }[]
              | null;
            charge?:
              | { status?: string; billing_period_start?: string }
              | { status?: string; billing_period_start?: string }[]
              | null;
          }[]
        ).filter((row) => {
          const res = Array.isArray(row.resident)
            ? row.resident[0]
            : row.resident;
          const chg = Array.isArray(row.charge) ? row.charge[0] : row.charge;
          return (
            Boolean(row.charge_id) &&
            res?.is_active === true &&
            chg?.status === 'outstanding' &&
            chg?.billing_period_start === currentMonthStartIso
          );
        }).length;
      } else if (!pendingReportsResult.error) {
        pendingProofsCount = pendingReportsResult.count ?? 0;
      }
    }

    if (!rpcError && summaryRpc?.success) {
      const stats: OwnerDashboardStats = {
        totalResidents: summaryRpc.stats?.totalResidents ?? 0,
        studentsInside: summaryRpc.stats?.studentsInside ?? 0,
        studentsOutside: summaryRpc.stats?.studentsOutside ?? 0,
        openComplaintsCount: summaryRpc.stats?.openComplaintsCount ?? 0,
        rentCollectedPaise,
        rentTotalPaise,
        pendingProofsCount,
        unpaidResidentsCount,
      };

      const menuMap = createEmptyOwnerMenus();
      if (summaryRpc.todayMenus) {
        for (const m of summaryRpc.todayMenus as OwnerFoodMenuRecord[]) {
          if (['breakfast', 'lunch', 'dinner'].includes(m.meal_type)) {
            menuMap[m.meal_type] = m;
          }
        }
      }

      const rpcWmSummary: OwnerWmSummary = summaryRpc.washingMachines
        ? {
            totalCount: summaryRpc.washingMachines.totalCount || 0,
            inUseCount: summaryRpc.washingMachines.inUseCount || 0,
            freeCount: summaryRpc.washingMachines.freeCount || 0,
            outOfOrderCount: summaryRpc.washingMachines.outOfOrderCount || 0,
          }
        : { totalCount: 0, inUseCount: 0, freeCount: 0, outOfOrderCount: 0 };

      const rawWmUnits: DashboardWmUnit[] =
        summaryRpc.washingMachines?.units || [];
      const { wmUnits, wmSummary } = await applyWmLocalOverrides(
        propertyId,
        rawWmUnits,
        rpcWmSummary
      );
      const rawActivities = (summaryRpc.recentActivities ||
        []) as RawRpcActivity[];
      const needsMovementEnrichment =
        rawActivities.length > 0 &&
        rawActivities.some((item) => !(item.eventTime || item.event_time));

      const recentMovementMap = needsMovementEnrichment
        ? await fetchRecentMovementMapSafe(
            propertyId,
            Math.max(5, rawActivities.length)
          )
        : null;

      const recentActivities: OwnerActivityItem[] = rawActivities.map(
        (item) => {
          const matched = recentMovementMap?.get(item.id);
          const isoTime =
            item.eventTime ?? item.event_time ?? matched?.event_time;
          const formattedTime = isoTime ? formatGateEventTimestamp(isoTime) : '';
          const resolvedResidentId =
            item.residentId ?? item.resident_id ?? matched?.resident_id;

          return {
            id: item.id,
            ...(resolvedResidentId ? { residentId: resolvedResidentId } : {}),
            residentName: item.residentName,
            roomNumber: item.roomNumber,
            direction: matched?.direction ?? item.direction,
            purpose: item.purpose ?? matched?.purpose ?? null,
            time: formattedTime || item.time,
          };
        }
      );

      const dashboardData: OwnerDashboardData = {
        stats,
        todayMenus: menuMap,
        recentActivities,
        wmSummary,
        wmUnits,
      };

      await setCached(ownerDashboardCacheKey(propertyId), dashboardData);
      return ok(dashboardData);
    }

    // Fallback: Individual queries if RPC not yet deployed
    const { data: residentsData, error: resError } = await supabase
      .from('residents')
      .select('id, full_name, room_number, property_id, is_active')
      .eq('property_id', propertyId);
    recordRoundTrip(traceLabel, 1);

    if (resError) throw resError;

    const allResidents: ResidentRecord[] = residentsData ?? [];
    const activeResidents = allResidents.filter((r) => r.is_active);
    const allResidentIds = allResidents.map((r) => r.id);

    if (allResidentIds.length === 0) {
      return ok({
        stats: {
          totalResidents: 0,
          studentsInside: 0,
          studentsOutside: 0,
          openComplaintsCount: 0,
          rentCollectedPaise,
          rentTotalPaise,
          pendingProofsCount,
          unpaidResidentsCount: 0,
        },
        todayMenus: createEmptyOwnerMenus(),
        recentActivities: [],
        wmSummary: {
          totalCount: 0,
          inUseCount: 0,
          freeCount: 0,
          outOfOrderCount: 0,
        },
        wmUnits: [],
      });
    }

    const [logsRes, menuRes, compRes, wmRes] = await Promise.all([
      supabase
        .from('movement_logs')
        .select(
          'id, resident_id, property_id, direction, event_time, note, purpose, expected_return_time, food_required'
        )
        .eq('property_id', propertyId)
        .order('event_time', { ascending: false })
        .limit(60),
      supabase
        .from('food_menus')
        .select('id, meal_type, items, notes, is_published')
        .eq('property_id', propertyId)
        .eq('menu_date', todayIsoDate),
      supabase
        .from('complaints')
        .select('id')
        .eq('property_id', propertyId)
        .eq('status', 'open'),
      supabase
        .from('washing_machines')
        .select(
          'id, property_id, machine_number, machine_name, is_active, status, current_resident_id, started_at, updated_at'
        )
        .eq('property_id', propertyId)
        .eq('is_active', true)
        .order('machine_number', { ascending: true }),
    ]);
    recordRoundTrip(traceLabel, 4);

    let logsData = logsRes.data;
    const logsError = logsRes.error;

    if (
      !logsError &&
      (!logsData || logsData.length === 0) &&
      allResidentIds.length > 0
    ) {
      const { data: fallbackData } = await supabase
        .from('movement_logs')
        .select(
          'id, resident_id, property_id, direction, event_time, note, purpose, expected_return_time, food_required'
        )
        .in('resident_id', allResidentIds)
        .order('event_time', { ascending: false })
        .limit(60);
      recordRoundTrip(traceLabel, 1);

      if (fallbackData && fallbackData.length > 0) {
        logsData = fallbackData;
      }
    }

    if (logsError) throw logsError;
    const logs: MovementLogRecord[] = logsData ?? [];

    const latestStatusMap = new Map<string, MovementLogRecord>();
    for (const log of logs) {
      if (!latestStatusMap.has(log.resident_id)) {
        latestStatusMap.set(log.resident_id, log);
      }
    }

    let insideCount = 0;
    let outsideCount = 0;
    for (const res of activeResidents) {
      const latest = latestStatusMap.get(res.id);
      if ((latest?.direction || 'IN') === 'IN') {
        insideCount += 1;
      } else {
        outsideCount += 1;
      }
    }

    const menuMap = createEmptyOwnerMenus();
    if (menuRes.error) {
      console.warn(
        '[OwnerDashboard] Could not fetch food menu:',
        menuRes.error.message
      );
    } else if (menuRes.data) {
      for (const m of menuRes.data as OwnerFoodMenuRecord[]) {
        if (['breakfast', 'lunch', 'dinner'].includes(m.meal_type)) {
          menuMap[m.meal_type] = m;
        }
      }
    }

    const openComplaintsCount = compRes.data?.length ?? 0;
    if (compRes.error) {
      console.warn(
        '[OwnerDashboard] Could not fetch complaints count:',
        compRes.error.message
      );
    }

    const residentMap = new Map<string, ResidentRecord>();
    for (const r of allResidents) {
      residentMap.set(r.id, r);
    }

    const activities: OwnerActivityItem[] = logs.slice(0, 2).map((log) => {
      const resident = residentMap.get(log.resident_id);
      return {
        id: log.id,
        residentId: log.resident_id,
        residentName: resident ? resident.full_name : 'Resident',
        roomNumber: resident?.room_number || '',
        direction: log.direction,
        purpose: log.purpose || null,
        time: formatGateEventTimestamp(log.event_time),
      };
    });

    let mappedUnits: DashboardWmUnit[] = [];
    let wmSummary: OwnerWmSummary = {
      totalCount: 0,
      inUseCount: 0,
      freeCount: 0,
      outOfOrderCount: 0,
    };

    if (wmRes.error) {
      console.warn(
        '[OwnerDashboard] Could not fetch washing machines:',
        wmRes.error.message
      );
    } else if (wmRes.data && wmRes.data.length > 0) {
      const rawMappedUnits: DashboardWmUnit[] = wmRes.data.map((w) => {
        const res = w.current_resident_id
          ? residentMap.get(w.current_resident_id)
          : null;
        return {
          id: w.id,
          property_id: w.property_id,
          machine_number: w.machine_number,
          machine_name: w.machine_name,
          is_active: w.is_active,
          status: w.status,
          current_resident_id: w.current_resident_id,
          current_resident_name: res?.full_name || null,
          current_resident_room: res?.room_number || null,
          started_at: w.started_at,
          updated_at: w.updated_at,
        };
      });
      const merged = await applyWmLocalOverrides(
        propertyId,
        rawMappedUnits,
        wmSummary
      );
      mappedUnits = merged.wmUnits;
      wmSummary = merged.wmSummary;
    }

    const fallbackResult: OwnerDashboardData = {
      stats: {
        totalResidents: activeResidents.length,
        studentsInside: insideCount,
        studentsOutside: outsideCount,
        openComplaintsCount,
        rentCollectedPaise,
        rentTotalPaise,
        pendingProofsCount,
        unpaidResidentsCount,
      },
      todayMenus: menuMap,
      recentActivities: activities,
      wmSummary,
      wmUnits: mappedUnits,
    };

    await setCached(ownerDashboardCacheKey(propertyId), fallbackResult);
    return ok(fallbackResult);
  } catch (err: unknown) {
    return fail(err, 'Failed to load dashboard.');
  } finally {
    endTrace(traceLabel);
  }
}

export async function releaseWashingMachineUnit(
  propertyId: string,
  machineId: string
): Promise<ServiceResult<void>> {
  const traceLabel = `mutation:release-wm:${propertyId}`;
  startTrace(traceLabel);
  try {
    const { error } = await supabase.rpc('release_washing_machine_unit', {
      p_property_id: propertyId,
      p_machine_id: machineId,
    });
    recordRoundTrip(traceLabel, 1);
    if (error) {
      return fail(error, 'Failed to release washing machine.');
    }
    await invalidatePrefix(ownerDashboardCacheKey(propertyId));
    return ok(undefined);
  } catch (err: unknown) {
    return fail(err, 'Failed to release washing machine.');
  } finally {
    endTrace(traceLabel);
  }
}

export async function setWashingMachineOutOfOrder(
  propertyId: string,
  machineId: string,
  outOfOrder: boolean
): Promise<ServiceResult<void>> {
  const traceLabel = `mutation:wm-out-of-order:${propertyId}`;
  startTrace(traceLabel);
  try {
    const targetStatus = outOfOrder ? 'out_of_order' : 'free';
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('washing_machines')
      .update({
        status: targetStatus,
        current_resident_id: null,
        started_at: null,
        updated_at: nowIso,
      })
      .eq('id', machineId)
      .eq('property_id', propertyId);
    recordRoundTrip(traceLabel, 1);

    if (error) {
      if (outOfOrder && isWmConstraintOrEnumError(error)) {
        const { error: resetErr } = await supabase
          .from('washing_machines')
          .update({
            status: 'free',
            current_resident_id: null,
            started_at: null,
            updated_at: nowIso,
          })
          .eq('id', machineId)
          .eq('property_id', propertyId);
        recordRoundTrip(traceLabel, 1);

        if (resetErr && isLikelyNetworkError(resetErr)) {
          return fail(resetErr, 'Failed to update washing machine status.');
        }

        await writeWmOutOfOrderOverride(propertyId, machineId, true);
        await invalidatePrefix(ownerDashboardCacheKey(propertyId));
        return ok(undefined);
      }
      return fail(error, 'Failed to update washing machine status.');
    }

    await writeWmOutOfOrderOverride(propertyId, machineId, outOfOrder);
    await invalidatePrefix(ownerDashboardCacheKey(propertyId));
    return ok(undefined);
  } catch (err: unknown) {
    return fail(err, 'Failed to update washing machine status.');
  } finally {
    endTrace(traceLabel);
  }
}

export async function fetchMovementAlertResident(
  residentId: string,
  propertyId: string
): Promise<{
  id: string;
  full_name: string;
  room_number: string;
  property_id: string;
} | null> {
  const { data: res } = await supabase
    .from('residents')
    .select('id, full_name, room_number, property_id')
    .eq('id', residentId)
    .single();

  if (!res || res.property_id !== propertyId) {
    return null;
  }
  return res;
}
