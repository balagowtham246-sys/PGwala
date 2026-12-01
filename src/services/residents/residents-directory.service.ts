import { endTrace, recordRoundTrip, startTrace } from '@/lib/perf-monitor';
import { getCached, setCached } from '@/lib/query-cache';
import { fail, ok, ServiceResult } from '@/lib/service-result';
import { supabase } from '@/lib/supabase';
import {
  getIstMonthStartIso,
  ResidentGender,
  sortRoomCodes,
} from '@/lib/ux-utils';

import {
  directoryCacheKey,
  fetchActiveResidentsRaw,
  RawResidentRow,
  readLocalResidentMetaBatch,
  ResidentDirectoryItem,
  ResidentsPageParams,
  ResidentsPageResult,
} from './residents.types';

export async function getCachedResidentsDirectory(
  propertyId: string
): Promise<ResidentDirectoryItem[] | null> {
  return getCached<ResidentDirectoryItem[]>(directoryCacheKey(propertyId));
}

export async function fetchResidentsDirectory(
  propertyId: string
): Promise<ServiceResult<ResidentDirectoryItem[]>> {
  const traceLabel = directoryCacheKey(propertyId);
  startTrace(traceLabel);

  try {
    try {
      const rpcRes = await supabase.rpc('get_residents_directory_summary', {
        p_property_id: propertyId,
      });
      if (!rpcRes.error && Array.isArray(rpcRes.data)) {
        recordRoundTrip(traceLabel, 1);
        const rows = rpcRes.data as {
          id: string;
          property_id: string;
          full_name: string;
          room_number: string;
          bed_label?: string | null;
          phone_number: string | null;
          gender?: ResidentGender | null;
          joining_date?: string | null;
          monthly_rent_paise?: number | null;
          deposit_paise?: number | null;
          is_active: boolean;
          updated_at?: string | null;
          created_at?: string | null;
          gate_status?: 'IN' | 'OUT' | null;
          last_gate_event_time?: string | null;
          pending_dues_paise?: number | null;
        }[];
        const residentIds = rows.map((r) => r.id);
        const localMetaMap = await readLocalResidentMetaBatch(residentIds);
        const items: ResidentDirectoryItem[] = rows.map((r) => {
          const meta = localMetaMap.get(r.id);
          return {
            id: r.id,
            propertyId: r.property_id,
            fullName: r.full_name,
            roomNumber: r.room_number,
            bedLabel: r.bed_label ?? meta?.bed_label ?? null,
            phoneNumber: r.phone_number,
            gender: (r.gender ?? meta?.gender ?? null) as ResidentGender | null,
            joiningDate:
              r.joining_date ??
              meta?.joining_date ??
              (r.created_at ? r.created_at.slice(0, 10) : null),
            monthlyRentPaise: Number(r.monthly_rent_paise ?? 0),
            depositPaise: Number(r.deposit_paise ?? meta?.deposit_paise ?? 0),
            isActive: r.is_active,
            updatedAt: r.updated_at ?? null,
            gateStatus: r.gate_status === 'OUT' ? 'OUT' : 'IN',
            lastGateEventTime: r.last_gate_event_time ?? null,
            pendingDuesPaise: Number(r.pending_dues_paise ?? 0),
          };
        });
        items.sort((a, b) => {
          const roomCmp = sortRoomCodes(a.roomNumber, b.roomNumber);
          if (roomCmp !== 0) return roomCmp;
          return a.fullName.localeCompare(b.fullName);
        });
        await setCached(directoryCacheKey(propertyId), items);
        return ok(items);
      }
    } catch {
      // Fallback to multi-query path if RPC is not deployed or unmocked in tests
    }

    const rawResidents = await fetchActiveResidentsRaw(propertyId, traceLabel);
    if (rawResidents.length === 0) {
      await setCached(directoryCacheKey(propertyId), []);
      return ok([]);
    }

    const residentIds = rawResidents.map((r) => r.id);
    const currentMonthStart = getIstMonthStartIso();

    const [logsRes, chargesRes] = await Promise.all([
      supabase
        .from('movement_logs')
        .select('resident_id, direction, event_time')
        .eq('property_id', propertyId)
        .order('event_time', { ascending: false })
        .limit(200),
      supabase
        .from('charges')
        .select('resident_id, amount_paise, status, billing_period_start')
        .eq('property_id', propertyId)
        .in('resident_id', residentIds)
        .neq('status', 'settled'),
    ]);
    recordRoundTrip(traceLabel, 2);

    const latestGateMap = new Map<
      string,
      { direction: 'IN' | 'OUT'; event_time: string }
    >();
    if (!logsRes.error && logsRes.data) {
      for (const log of logsRes.data as {
        resident_id: string;
        direction: 'IN' | 'OUT';
        event_time: string;
      }[]) {
        if (!latestGateMap.has(log.resident_id)) {
          latestGateMap.set(log.resident_id, {
            direction: log.direction,
            event_time: log.event_time,
          });
        }
      }
    }

    const duesMap = new Map<string, number>();
    if (!chargesRes.error && chargesRes.data) {
      for (const chg of chargesRes.data as {
        resident_id: string;
        amount_paise: number;
        status: string;
        billing_period_start: string;
      }[]) {
        if (
          chg.status !== 'settled' &&
          chg.status !== 'paid' &&
          chg.status !== 'cancelled'
        ) {
          duesMap.set(
            chg.resident_id,
            (duesMap.get(chg.resident_id) ?? 0) + (chg.amount_paise || 0)
          );
        } else if (chg.billing_period_start === currentMonthStart) {
          if (!duesMap.has(chg.resident_id)) duesMap.set(chg.resident_id, 0);
        }
      }
    }

    const localMetaMap = await readLocalResidentMetaBatch(residentIds);
    const items: ResidentDirectoryItem[] = rawResidents.map((r) => {
      const meta = localMetaMap.get(r.id);
      const latestGate = latestGateMap.get(r.id);
      return {
        id: r.id,
        propertyId: r.property_id,
        fullName: r.full_name,
        roomNumber: r.room_number,
        bedLabel: r.bed_label ?? meta?.bed_label ?? null,
        phoneNumber: r.phone_number,
        gender: (r.gender ?? meta?.gender ?? null) as ResidentGender | null,
        joiningDate:
          r.joining_date ??
          meta?.joining_date ??
          (r.created_at ? r.created_at.slice(0, 10) : null),
        monthlyRentPaise: r.monthly_rent_paise ?? 0,
        depositPaise: r.deposit_paise ?? meta?.deposit_paise ?? 0,
        isActive: r.is_active,
        updatedAt: r.updated_at ?? null,
        gateStatus: latestGate?.direction ?? 'IN',
        lastGateEventTime: latestGate?.event_time ?? null,
        pendingDuesPaise: duesMap.get(r.id) ?? 0,
      };
    });

    items.sort((a, b) => {
      const roomCmp = sortRoomCodes(a.roomNumber, b.roomNumber);
      if (roomCmp !== 0) return roomCmp;
      return a.fullName.localeCompare(b.fullName);
    });

    await setCached(directoryCacheKey(propertyId), items);
    return ok(items);
  } catch (err) {
    return fail(err, 'Could not load residents directory.');
  } finally {
    endTrace(traceLabel);
  }
}

let realtimeChannelSeq = 0;

export function subscribePropertyResidentsRealtime(
  propertyId: string,
  onChange: () => void
): () => void {
  realtimeChannelSeq += 1;
  const channel = supabase
    .channel(`residents-dir-${propertyId}-${realtimeChannelSeq}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'residents',
        filter: `property_id=eq.${propertyId}`,
      },
      onChange
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'movement_logs',
        filter: `property_id=eq.${propertyId}`,
      },
      onChange
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

const DEFAULT_RESIDENTS_PAGE_SIZE = 50;
const MAX_RESIDENTS_PAGE_SIZE = 100;

/**
 * Paginated resident fetcher using PostgREST `.range()` for properties with 100+ residents.
 */
export async function fetchResidentsPage(
  params: ResidentsPageParams
): Promise<ServiceResult<ResidentsPageResult>> {
  const limit = Math.min(
    MAX_RESIDENTS_PAGE_SIZE,
    Math.max(1, params.limit ?? DEFAULT_RESIDENTS_PAGE_SIZE)
  );
  const offset = Math.max(0, params.offset ?? 0);
  const from = offset;
  const to = offset + limit - 1;

  try {
    let query = supabase
      .from('residents')
      .select(
        'id, property_id, profile_id, full_name, room_number, bed_label, phone_number, gender, joining_date, monthly_rent_paise, deposit_paise, emergency_contact, notes, is_active, updated_at, created_at',
        { count: 'exact' }
      )
      .eq('property_id', params.propertyId);

    if (params.activeOnly !== false) {
      query = query.eq('is_active', true);
    }

    const { data, error, count } = await query
      .order('room_number', { ascending: true })
      .order('full_name', { ascending: true })
      .range(from, to);

    if (error) {
      return fail(error, 'Could not load residents page.');
    }

    const items = (data as RawResidentRow[]) ?? [];
    const total = count ?? offset + items.length;
    const nextOffset = offset + items.length;
    return ok({
      items,
      total,
      hasMore: nextOffset < total,
      nextOffset,
    });
  } catch (err) {
    return fail(err, 'Could not load residents page.');
  }
}
