import { endTrace, recordRoundTrip, startTrace } from '@/lib/perf-monitor';
import { invalidatePrefix } from '@/lib/query-cache';
import { fail, ok, ServiceResult } from '@/lib/service-result';
import { supabase } from '@/lib/supabase';
import {
  getIstMonthStartIso,
  PropertyGenderType,
  ResidentGender,
} from '@/lib/ux-utils';

import {
  isMissingSchemaError,
  isUniqueViolation,
  RawResidentRow,
  readLocalResidentMeta,
  ResidentChargeSummary,
  ResidentComplaintItem,
  ResidentMovementItem,
  ResidentProfileData,
  RESIDENTS_CACHE_PREFIX,
  ResidentUpdatePatch,
  UpdateResidentLockResult,
  writeLocalResidentMeta,
} from './residents.types';
import { fetchRoomsWithOccupancy } from './rooms.service';

type RawResidentWithProperty = RawResidentRow & {
  property?:
    | { id: string; name: string; gender_type?: string | null }
    | { id: string; name: string; gender_type?: string | null }[]
    | null;
};

async function loadRawResidentProfileRow(
  residentId: string,
  traceLabel: string
): Promise<RawResidentWithProperty | null> {
  const richRes = await supabase
    .from('residents')
    .select(
      `
        id,
        property_id,
        profile_id,
        full_name,
        room_number,
        bed_label,
        phone_number,
        gender,
        joining_date,
        left_at,
        monthly_rent_paise,
        deposit_paise,
        emergency_contact,
        notes,
        is_active,
        updated_at,
        created_at,
        meal_opt_in,
        property:properties (
          id,
          name,
          gender_type
        )
      `
    )
    .eq('id', residentId)
    .maybeSingle();
  recordRoundTrip(traceLabel, 1);

  if (!richRes.error) {
    return (richRes.data as RawResidentWithProperty | null) ?? null;
  }

  if (!isMissingSchemaError(richRes.error)) {
    throw richRes.error;
  }

  const basicRes = await supabase
    .from('residents')
    .select(
      `
        id,
        property_id,
        profile_id,
        full_name,
        room_number,
        phone_number,
        monthly_rent_paise,
        is_active,
        created_at,
        meal_opt_in,
        property:properties (
          id,
          name
        )
      `
    )
    .eq('id', residentId)
    .maybeSingle();
  recordRoundTrip(traceLabel, 1);

  if (basicRes.error) throw basicRes.error;
  return (basicRes.data as RawResidentWithProperty | null) ?? null;
}

export async function fetchResidentProfile(
  residentId: string
): Promise<ServiceResult<ResidentProfileData>> {
  const traceLabel = `residents:profile:${residentId}`;
  startTrace(traceLabel);

  try {
    const sevenDaysAgo = new Date(
      Date.now() - 7 * 24 * 60 * 60 * 1000
    ).toISOString();

    // Run all profile queries in parallel (collapses 3-step sequential waterfall into 1 round trip)
    const [rawRes, localMeta, chargesRes, logsRes, latestLogRes, complaintsRes] =
      await Promise.all([
        loadRawResidentProfileRow(residentId, traceLabel),
        readLocalResidentMeta(residentId),
        supabase
          .from('charges')
          .select(
            'id, category, amount_paise, status, billing_period_start, due_date, payment_allocations(settled_amount_paise, status)'
          )
          .eq('resident_id', residentId)
          .order('billing_period_start', { ascending: false })
          .limit(12),
        supabase
          .from('movement_logs')
          .select(
            'id, direction, event_time, purpose, expected_return_time, expected_return_date, food_required, note'
          )
          .eq('resident_id', residentId)
          .gte('event_time', sevenDaysAgo)
          .order('event_time', { ascending: false })
          .limit(30),
        supabase
          .from('movement_logs')
          .select(
            'id, direction, event_time, purpose, expected_return_time, expected_return_date, food_required, note'
          )
          .eq('resident_id', residentId)
          .order('event_time', { ascending: false })
          .limit(1),
        supabase
          .from('complaints')
          .select(
            'id, category, priority, status, title, description, created_at, resolution_notes'
          )
          .eq('resident_id', residentId)
          .order('created_at', { ascending: false })
          .limit(20),
      ]);
    recordRoundTrip(traceLabel, 4);

    if (!rawRes) {
      return fail(new Error('Resident not found.'));
    }

    const propObj = Array.isArray(rawRes.property)
      ? rawRes.property[0]
      : rawRes.property;

    type RawChargeWithAllocs = ResidentChargeSummary & {
      payment_allocations?: { settled_amount_paise: number; status?: string }[] | null;
    };

    const rawCharges = ((chargesRes.data ?? []) as RawChargeWithAllocs[]).filter(
      (c) => c.status !== 'cancelled'
    );
    const recentCharges: ResidentChargeSummary[] = rawCharges.map(
      ({ payment_allocations: _allocs, ...charge }) => charge
    );
    const currentMonthStart = getIstMonthStartIso();
    const currentMonthRent = recentCharges.find(
      (c) =>
        c.category === 'rent' && c.billing_period_start === currentMonthStart
    );

    const pendingDuesPaise = rawCharges
      .filter((c) => c.status !== 'settled' && c.status !== 'paid')
      .reduce((sum, c) => {
        const paidPaise = (c.payment_allocations ?? [])
          .filter((a) => !a.status || a.status === 'active')
          .reduce((acc, a) => acc + (a.settled_amount_paise || 0), 0);
        return sum + Math.max(0, (c.amount_paise || 0) - paidPaise);
      }, 0);

    const currentMonthDuesStatus: ResidentProfileData['currentMonthDuesStatus'] =
      !currentMonthRent
        ? 'not_generated'
        : currentMonthRent.status === 'settled' ||
            currentMonthRent.status === 'paid'
          ? 'paid'
          : 'unpaid';

    const lastSevenDaysLogs = (logsRes.data ?? []) as ResidentMovementItem[];
    const latestOverallLog =
      ((latestLogRes.data ?? []) as ResidentMovementItem[])[0] ?? null;
    const latestLog = lastSevenDaysLogs[0] ?? latestOverallLog;
    const gateStatus: 'IN' | 'OUT' = latestLog?.direction ?? 'IN';

    const recentComplaints = (complaintsRes.data ?? []) as ResidentComplaintItem[];
    const openComplaintsCount = recentComplaints.filter(
      (c) => c.status === 'open' || c.status === 'in_progress'
    ).length;
    const resolvedComplaintsCount = recentComplaints.filter(
      (c) => c.status === 'resolved'
    ).length;

    const onLeave =
      gateStatus === 'OUT' && Boolean(latestLog?.expected_return_date);
    const mealOptIn = rawRes.meal_opt_in !== false;
    const dinnerIncludedByGate =
      gateStatus === 'IN' || (!onLeave && Boolean(latestLog?.food_required));
    const dinnerRegisteredToday = mealOptIn && dinnerIncludedByGate;
    const dinnerStatusLabel = !mealOptIn
      ? 'Opted out of daily meals'
      : onLeave
        ? `Meals paused (On leave until ${latestLog?.expected_return_date})`
        : gateStatus === 'IN'
          ? 'Registered (Inside PG)'
          : latestLog?.food_required
            ? 'Registered (Returning for dinner)'
            : 'Not required today (Outside PG)';

    return ok({
      id: rawRes.id,
      propertyId: rawRes.property_id,
      propertyName: propObj?.name || 'PG Property',
      propertyGender: (propObj?.gender_type as PropertyGenderType) || 'coed',
      profileId: rawRes.profile_id ?? null,
      fullName: rawRes.full_name,
      roomNumber: rawRes.room_number,
      bedLabel: rawRes.bed_label ?? localMeta?.bed_label ?? null,
      phoneNumber: rawRes.phone_number,
      gender: (rawRes.gender ?? localMeta?.gender ?? null) as ResidentGender | null,
      joiningDate:
        rawRes.joining_date ??
        localMeta?.joining_date ??
        (rawRes.created_at ? rawRes.created_at.slice(0, 10) : null),
      leftAt: rawRes.left_at ?? null,
      monthlyRentPaise: rawRes.monthly_rent_paise ?? 0,
      depositPaise: rawRes.deposit_paise ?? localMeta?.deposit_paise ?? 0,
      emergencyContact:
        rawRes.emergency_contact ?? localMeta?.emergency_contact ?? null,
      notes: rawRes.notes ?? localMeta?.notes ?? null,
      isActive: rawRes.is_active,
      updatedAt: rawRes.updated_at ?? null,
      currentMonthDuesStatus,
      pendingDuesPaise,
      recentCharges,
      gateStatus,
      lastGateEventTime: latestLog?.event_time ?? null,
      lastSevenDaysLogs,
      openComplaintsCount,
      resolvedComplaintsCount,
      recentComplaints,
      dinnerRegisteredToday,
      dinnerStatusLabel,
    });
  } catch (err) {
    return fail(err, 'Could not load resident profile.');
  } finally {
    endTrace(traceLabel);
  }
}

export async function updateResidentWithLock(
  residentId: string,
  propertyId: string,
  loadedUpdatedAt: string | null,
  patch: ResidentUpdatePatch
): Promise<ServiceResult<UpdateResidentLockResult>> {
  const traceLabel = `residents:update:${residentId}`;
  startTrace(traceLabel);

  try {
    if (loadedUpdatedAt) {
      const checkRes = await supabase
        .from('residents')
        .select('id, updated_at')
        .eq('id', residentId)
        .maybeSingle();
      recordRoundTrip(traceLabel, 1);

      if (
        !checkRes.error &&
        checkRes.data?.updated_at &&
        checkRes.data.updated_at !== loadedUpdatedAt
      ) {
        return ok({
          status: 'stale',
          message:
            'This resident was updated on another device. Reload the latest details before saving.',
        });
      }
    }

    if (patch.room_number !== undefined && patch.bed_label !== undefined) {
      const roomsRes = await fetchRoomsWithOccupancy(propertyId, {
        residentGender: patch.gender ?? undefined,
        excludeResidentId: residentId,
      });

      if (roomsRes.ok) {
        const targetRoom = roomsRes.data.find(
          (r) =>
            r.roomNumber.trim().toLowerCase() ===
            patch.room_number!.trim().toLowerCase()
        );
        if (targetRoom) {
          if (!targetRoom.isGenderAllowed) {
            return ok({
              status: 'gender_mismatch',
              message: `Room ${targetRoom.roomNumber} is reserved for another gender.`,
            });
          }
          if (patch.bed_label) {
            const targetBed = targetRoom.beds.find(
              (b) => b.bedLabel.toLowerCase() === patch.bed_label!.toLowerCase()
            );
            if (targetBed && !targetBed.isFree) {
              return ok({
                status: 'bed_taken',
                message: `${patch.bed_label} in Room ${targetRoom.roomNumber} was just assigned to ${targetBed.occupiedBy?.fullName || 'another resident'}. Please pick a free bed.`,
              });
            }
          }
        }
      }
    }

    const fullPayload: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(patch)) {
      if (v !== undefined) fullPayload[k] = v;
    }

    let query = supabase
      .from('residents')
      .update(fullPayload)
      .eq('id', residentId);
    if (loadedUpdatedAt) {
      query = query.eq('updated_at', loadedUpdatedAt);
    }

    const richUpdate = await query.select('id, updated_at').maybeSingle();
    recordRoundTrip(traceLabel, 1);

    if (richUpdate.error) {
      if (isUniqueViolation(richUpdate.error)) {
        return ok({
          status: 'bed_taken',
          message:
            'That bed was taken by another resident just now. Please choose another bed.',
        });
      }

      if (isMissingSchemaError(richUpdate.error)) {
        const corePayload: Record<string, unknown> = {};
        if (patch.full_name !== undefined) corePayload.full_name = patch.full_name;
        if (patch.room_number !== undefined) corePayload.room_number = patch.room_number;
        if (patch.phone_number !== undefined) corePayload.phone_number = patch.phone_number;
        if (patch.monthly_rent_paise !== undefined) {
          corePayload.monthly_rent_paise = patch.monthly_rent_paise;
        }

        const { error: coreErr } = await supabase
          .from('residents')
          .update(corePayload)
          .eq('id', residentId);
        recordRoundTrip(traceLabel, 1);
        if (coreErr) return fail(coreErr, 'Could not update resident.');

        for (const key of [
          'bed_label',
          'gender',
          'joining_date',
          'deposit_paise',
          'emergency_contact',
          'notes',
        ] as const) {
          if (patch[key] !== undefined) {
            await supabase
              .from('residents')
              .update({ [key]: patch[key] })
              .eq('id', residentId)
              .then(
                () => undefined,
                () => undefined
              );
          }
        }

        await writeLocalResidentMeta(residentId, {
          bed_label: patch.bed_label,
          gender: patch.gender,
          joining_date: patch.joining_date,
          deposit_paise: patch.deposit_paise,
          emergency_contact: patch.emergency_contact,
          notes: patch.notes,
        });

        await Promise.all([
          invalidatePrefix(RESIDENTS_CACHE_PREFIX),
          invalidatePrefix('dashboard:'),
          invalidatePrefix('billing:'),
        ]);
        return ok({ status: 'saved', updatedAt: null });
      }

      return fail(richUpdate.error, 'Could not update resident.');
    }

    if (loadedUpdatedAt && !richUpdate.data) {
      return ok({
        status: 'stale',
        message:
          'Another device updated this resident while you were editing. Reload before saving.',
      });
    }

    await writeLocalResidentMeta(residentId, {
      bed_label: patch.bed_label,
      gender: patch.gender,
      joining_date: patch.joining_date,
      deposit_paise: patch.deposit_paise,
      emergency_contact: patch.emergency_contact,
      notes: patch.notes,
    });

    await Promise.all([
      invalidatePrefix(RESIDENTS_CACHE_PREFIX),
      invalidatePrefix('dashboard:'),
      invalidatePrefix('billing:'),
      invalidatePrefix('announcements:'),
      invalidatePrefix('resident-ctx:'),
    ]);

    return ok({
      status: 'saved',
      updatedAt: (richUpdate.data?.updated_at as string | undefined) ?? null,
    });
  } catch (err) {
    return fail(err, 'Failed to save resident changes.');
  } finally {
    endTrace(traceLabel);
  }
}

export async function checkoutResident(input: {
  residentId: string;
  propertyId: string;
  leavingDateIso: string;
  generateFinalBill: boolean;
  finalBillPaise: number;
}): Promise<
  ServiceResult<{ finalBillCreated: boolean; releasedMachinesCount: number }>
> {
  const traceLabel = `residents:checkout:${input.residentId}`;
  startTrace(traceLabel);

  try {
    let finalBillCreated = false;
    let releasedMachinesCount = 0;

    // Prefer single-roundtrip atomic SECURITY DEFINER RPC (works safely under charges RLS)
    let usedAtomicRpc = false;
    if (typeof supabase.rpc === 'function') {
      const rpcRes = await supabase.rpc('checkout_resident_atomic', {
        p_property_id: input.propertyId,
        p_resident_id: input.residentId,
        p_leaving_date: input.leavingDateIso,
        p_generate_final_bill: input.generateFinalBill,
        p_final_bill_paise: Math.max(0, Math.round(input.finalBillPaise || 0)),
      });

      if (rpcRes && !rpcRes.error && rpcRes.data) {
        recordRoundTrip(traceLabel, 1);
        const payload = rpcRes.data as {
          success?: boolean;
          error?: string;
          final_bill_created?: boolean;
          released_machines_count?: number;
        };
        if (payload.success === false) {
          return fail(
            new Error(payload.error || 'Could not check out resident.')
          );
        }
        usedAtomicRpc = true;
        finalBillCreated = Boolean(payload.final_bill_created);
        releasedMachinesCount = Number(payload.released_machines_count ?? 0);
      } else if (
        rpcRes?.error &&
        rpcRes.error.code !== '42883' &&
        rpcRes.error.code !== 'PGRST202' &&
        !(rpcRes.error.message || '').toLowerCase().includes('checkout_resident_atomic')
      ) {
        return fail(rpcRes.error, 'Could not check out resident.');
      }
    }

    if (!usedAtomicRpc) {
      if (input.generateFinalBill && input.finalBillPaise > 0) {
        const periodStart = `${input.leavingDateIso.slice(0, 7)}-01`;
        const { error: chargeErr } = await supabase.from('charges').insert({
          property_id: input.propertyId,
          resident_id: input.residentId,
          category: 'rent',
          amount_paise: input.finalBillPaise,
          rent_amount_paise: input.finalBillPaise,
          wm_amount_paise: 0,
          status: 'outstanding',
          billing_period_start: periodStart,
          due_date: input.leavingDateIso,
        });
        recordRoundTrip(traceLabel, 1);

        if (!chargeErr) {
          finalBillCreated = true;
        }
      }

      const [wmOutcome] = await Promise.all([
        (async () => {
          try {
            const wmRes = await supabase
              .from('washing_machines')
              .update({
                status: 'free',
                current_resident_id: null,
                started_at: null,
              })
              .eq('property_id', input.propertyId)
              .eq('current_resident_id', input.residentId)
              .eq('status', 'in_use')
              .select('id');
            if (!wmRes.error && Array.isArray(wmRes.data)) {
              return wmRes.data.length;
            }
          } catch {
            // Non-fatal
          }
          return 0;
        })(),
        (async () => {
          try {
            await supabase
              .from('washing_machine_requests')
              .update({ status: 'rejected' })
              .eq('property_id', input.propertyId)
              .eq('resident_id', input.residentId)
              .eq('status', 'pending');
          } catch {
            // Non-fatal
          }
        })(),
      ]);
      releasedMachinesCount = wmOutcome;

      const richRes = await supabase
        .from('residents')
        .update({
          is_active: false,
          left_at: input.leavingDateIso,
        })
        .eq('id', input.residentId);
      recordRoundTrip(traceLabel, 1);

      if (richRes.error && isMissingSchemaError(richRes.error)) {
        const basicRes = await supabase
          .from('residents')
          .update({ is_active: false })
          .eq('id', input.residentId);
        recordRoundTrip(traceLabel, 1);
        if (basicRes.error) {
          return fail(basicRes.error, 'Could not check out resident.');
        }
      } else if (richRes.error) {
        return fail(richRes.error, 'Could not check out resident.');
      }

      try {
        await supabase.rpc('invalidate_resident_push_tokens', {
          p_property_id: input.propertyId,
          p_resident_id: input.residentId,
        });
      } catch {
        // Non-fatal if migration 29 not yet applied
      }
    }

    await Promise.all([
      invalidatePrefix(RESIDENTS_CACHE_PREFIX),
      invalidatePrefix('dashboard:'),
      invalidatePrefix('billing:'),
      invalidatePrefix('announcements:'),
      invalidatePrefix('resident-ctx:'),
    ]);

    return ok({ finalBillCreated, releasedMachinesCount });
  } catch (err) {
    return fail(err, 'Failed to check out resident.');
  } finally {
    endTrace(traceLabel);
  }
}

export async function ownerRecordMovement(
  propertyId: string,
  residentId: string,
  direction: 'IN' | 'OUT',
  recordedByUserId?: string
): Promise<ServiceResult<void>> {
  const traceLabel = `residents:gate:${residentId}`;
  startTrace(traceLabel);
  try {
    const { error } = await supabase.from('movement_logs').insert({
      property_id: propertyId,
      resident_id: residentId,
      direction,
      food_required: direction === 'IN',
      recorded_by: recordedByUserId ?? null,
      note: 'Recorded by owner',
    });
    recordRoundTrip(traceLabel, 1);

    if (error) {
      return fail(error, 'Could not update gate status.');
    }

    await Promise.all([
      invalidatePrefix(RESIDENTS_CACHE_PREFIX),
      invalidatePrefix('dashboard:'),
    ]);
    return ok(undefined);
  } catch (err) {
    return fail(err, 'Could not update gate status.');
  } finally {
    endTrace(traceLabel);
  }
}

export async function ownerCreateComplaint(
  propertyId: string,
  residentId: string,
  input: {
    category: string;
    priority: string;
    title: string;
    description: string;
  }
): Promise<ServiceResult<void>> {
  const traceLabel = `residents:complaint:${propertyId}`;
  startTrace(traceLabel);
  try {
    const { error } = await supabase.from('complaints').insert({
      property_id: propertyId,
      resident_id: residentId,
      category: input.category,
      priority: input.priority,
      title: input.title.trim(),
      description: input.description.trim(),
      status: 'open',
    });
    recordRoundTrip(traceLabel, 1);

    if (error) {
      return fail(error, 'Could not log complaint.');
    }

    await Promise.all([
      invalidatePrefix(RESIDENTS_CACHE_PREFIX),
      invalidatePrefix('dashboard:'),
    ]);
    return ok(undefined);
  } catch (err) {
    return fail(err, 'Could not log complaint.');
  } finally {
    endTrace(traceLabel);
  }
}
