import { endTrace, recordRoundTrip, startTrace } from '@/lib/perf-monitor';
import { fail, ok, ServiceResult } from '@/lib/service-result';
import { supabase } from '@/lib/supabase';
import {
  isPropertyCompatibleWithGender,
  normalizeRoomCode,
  PropertyGenderType,
  ResidentGender,
  sortRoomCodes,
} from '@/lib/ux-utils';

import {
  BedSlot,
  fetchActiveResidentsRaw,
  isMissingSchemaError,
  readLocalResidentMetaBatch,
  readLocalRooms,
  RoomDefinition,
  RoomWithOccupancy,
  writeLocalRooms,
} from './residents.types';

async function fetchRoomsTableRaw(
  propertyId: string,
  traceLabel: string
): Promise<RoomDefinition[]> {
  const localRooms = await readLocalRooms(propertyId);
  let { data, error } = await supabase
    .from('rooms')
    .select('id, property_id, room_number, total_beds, gender_type, is_ac')
    .eq('property_id', propertyId);
  recordRoundTrip(traceLabel, 1);

  if (error && isMissingSchemaError(error)) {
    const fallback = await supabase
      .from('rooms')
      .select('id, property_id, room_number, total_beds, gender_type')
      .eq('property_id', propertyId);
    data = fallback.data as typeof data;
    error = fallback.error;
  }

  if (error) {
    if (isMissingSchemaError(error)) {
      return localRooms;
    }
    throw error;
  }

  const dbRooms = (data as RoomDefinition[]) ?? [];
  const merged = new Map<string, RoomDefinition>();
  const absorbRoom = (r: RoomDefinition) => {
    const cleanCode = normalizeRoomCode(r.room_number) || r.room_number.trim();
    const key = cleanCode.toLowerCase();
    const prev = merged.get(key);
    merged.set(key, {
      ...r,
      room_number: cleanCode,
      total_beds: prev
        ? Math.max(prev.total_beds || 1, r.total_beds || 1)
        : r.total_beds,
    });
  };
  for (const r of localRooms) absorbRoom(r);
  for (const r of dbRooms) absorbRoom(r);
  return Array.from(merged.values());
}

export async function fetchRoomsWithOccupancy(
  propertyId: string,
  options?: {
    residentGender?: ResidentGender;
    propertyGender?: PropertyGenderType;
    excludeResidentId?: string;
  }
): Promise<ServiceResult<RoomWithOccupancy[]>> {
  const traceLabel = `residents:rooms:${propertyId}`;
  startTrace(traceLabel);
  try {
    const [dbRooms, rawResidents] = await Promise.all([
      fetchRoomsTableRaw(propertyId, traceLabel),
      fetchActiveResidentsRaw(propertyId, traceLabel),
    ]);

    const localMetaMap = await readLocalResidentMetaBatch(
      rawResidents.map((r) => r.id)
    );
    const residents = rawResidents.map((r) => {
      const meta = localMetaMap.get(r.id);
      return {
        ...r,
        bed_label: r.bed_label ?? meta?.bed_label ?? null,
        gender: (r.gender ?? meta?.gender ?? null) as ResidentGender | null,
      };
    });

    const roomsMap = new Map<string, RoomDefinition>();
    const canonicalCodeMap = new Map<string, string>();
    for (const room of dbRooms) {
      const norm = normalizeRoomCode(room.room_number) || room.room_number.trim();
      const key = norm.toLowerCase();
      canonicalCodeMap.set(key, norm);
      roomsMap.set(key, { ...room, room_number: norm });
    }

    const occupantsByRoom = new Map<string, typeof residents>();
    for (const res of residents) {
      const norm = normalizeRoomCode(res.room_number) || res.room_number.trim();
      const key = norm.toLowerCase();
      if (!canonicalCodeMap.has(key)) {
        canonicalCodeMap.set(key, norm);
      }
      const list = occupantsByRoom.get(key) ?? [];
      list.push(res);
      occupantsByRoom.set(key, list);

      if (!roomsMap.has(key)) {
        roomsMap.set(key, {
          property_id: propertyId,
          room_number: canonicalCodeMap.get(key)!,
          total_beds: Math.max(2, list.length),
          gender_type: options?.propertyGender ?? 'coed',
        });
      }
    }

    const sortedKeys = Array.from(roomsMap.keys()).sort((aKey, bKey) =>
      sortRoomCodes(canonicalCodeMap.get(aKey)!, canonicalCodeMap.get(bKey)!)
    );
    const result: RoomWithOccupancy[] = sortedKeys.map((key) => {
      const roomNumber = canonicalCodeMap.get(key)!;
      const def = roomsMap.get(key)!;
      const roomOccupants = occupantsByRoom.get(key) ?? [];
      const otherOccupants = roomOccupants.filter(
        (r) => r.id !== options?.excludeResidentId
      );

      let effectiveGender: PropertyGenderType = def.gender_type ?? 'coed';
      if (
        effectiveGender === 'coed' &&
        options?.propertyGender &&
        options.propertyGender !== 'coed'
      ) {
        effectiveGender = options.propertyGender;
      }

      const isGenderAllowed = options?.residentGender
        ? isPropertyCompatibleWithGender(effectiveGender, options.residentGender)
        : true;

      const totalBeds = Math.max(def.total_beds || 1, roomOccupants.length);
      const bedLabels = Array.from(
        { length: totalBeds },
        (_, idx) => `Bed ${idx + 1}`
      );
      const bedOccupantMap = new Map<string, { id: string; fullName: string }>();

      const unslottedOccupants: typeof otherOccupants = [];
      for (const occ of otherOccupants) {
        if (
          occ.bed_label &&
          bedLabels.includes(occ.bed_label) &&
          !bedOccupantMap.has(occ.bed_label)
        ) {
          bedOccupantMap.set(occ.bed_label, {
            id: occ.id,
            fullName: occ.full_name,
          });
        } else if (occ.bed_label && !bedLabels.includes(occ.bed_label)) {
          bedLabels.push(occ.bed_label);
          bedOccupantMap.set(occ.bed_label, {
            id: occ.id,
            fullName: occ.full_name,
          });
        } else {
          unslottedOccupants.push(occ);
        }
      }

      for (const occ of unslottedOccupants) {
        const nextFree = bedLabels.find((b) => !bedOccupantMap.has(b));
        if (nextFree) {
          bedOccupantMap.set(nextFree, { id: occ.id, fullName: occ.full_name });
        }
      }

      const beds: BedSlot[] = bedLabels.map((label) => {
        const occupiedBy = bedOccupantMap.get(label) ?? null;
        return {
          bedLabel: label,
          isFree: !occupiedBy,
          occupiedBy,
        };
      });

      const occupiedBeds = beds.filter((b) => !b.isFree).length;
      const freeBeds = Math.max(0, beds.length - occupiedBeds);

      return {
        roomNumber,
        totalBeds: beds.length,
        freeBeds,
        occupiedBeds,
        genderType: effectiveGender,
        isGenderAllowed,
        isAc: Boolean(def.is_ac),
        beds,
      };
    });

    return ok(result);
  } catch (err) {
    return fail(err, 'Could not load rooms and beds.');
  } finally {
    endTrace(traceLabel);
  }
}

export async function createRoom(
  propertyId: string,
  input: {
    roomNumber: string;
    totalBeds: number;
    genderType: PropertyGenderType;
    isAc?: boolean;
  }
): Promise<ServiceResult<RoomDefinition>> {
  const cleanRoom = normalizeRoomCode(input.roomNumber);
  if (!cleanRoom) {
    return fail(new Error('Room number is required.'));
  }
  const cleanBeds = Math.max(1, Math.min(20, Math.round(input.totalBeds || 2)));
  const isAc = Boolean(input.isAc);
  const traceLabel = `residents:create-room:${propertyId}`;
  startTrace(traceLabel);

  try {
    const payload: RoomDefinition = {
      property_id: propertyId,
      room_number: cleanRoom,
      total_beds: cleanBeds,
      gender_type: input.genderType,
      is_ac: isAc,
    };

    let { data, error } = await supabase
      .from('rooms')
      .upsert(payload, { onConflict: 'property_id,room_number' })
      .select('id, property_id, room_number, total_beds, gender_type, is_ac')
      .single();
    recordRoundTrip(traceLabel, 1);

    if (error && isMissingSchemaError(error)) {
      const legacyPayload = {
        property_id: propertyId,
        room_number: cleanRoom,
        total_beds: cleanBeds,
        gender_type: input.genderType,
      };
      const fallback = await supabase
        .from('rooms')
        .upsert(legacyPayload, { onConflict: 'property_id,room_number' })
        .select('id, property_id, room_number, total_beds, gender_type')
        .single();
      data = fallback.data ? { ...fallback.data, is_ac: isAc } : null;
      error = fallback.error;
    }

    if (error && !isMissingSchemaError(error)) {
      return fail(error, 'Could not save room.');
    }

    const saved = (data as RoomDefinition) ?? payload;
    const existingLocal = await readLocalRooms(propertyId);
    const nextLocal = existingLocal.filter(
      (r) =>
        normalizeRoomCode(r.room_number).toLowerCase() !==
        cleanRoom.toLowerCase()
    );
    nextLocal.push({
      ...saved,
      room_number: cleanRoom,
      total_beds: cleanBeds,
      is_ac: isAc,
    });
    await writeLocalRooms(propertyId, nextLocal);

    return ok({
      ...saved,
      room_number: cleanRoom,
      total_beds: cleanBeds,
      is_ac: isAc,
    });
  } catch (err) {
    return fail(err, 'Could not create room.');
  } finally {
    endTrace(traceLabel);
  }
}

export async function renameRoom(
  propertyId: string,
  oldRoomNumber: string,
  input: {
    roomNumber: string;
    totalBeds: number;
    genderType: PropertyGenderType;
    isAc?: boolean;
  }
): Promise<ServiceResult<RoomDefinition>> {
  const cleanOld = normalizeRoomCode(oldRoomNumber);
  const cleanNext = normalizeRoomCode(input.roomNumber);
  if (!cleanNext) {
    return fail(new Error('Room number is required.'));
  }
  if (cleanOld.toLowerCase() === cleanNext.toLowerCase()) {
    return createRoom(propertyId, input);
  }

  const cleanBeds = Math.max(1, Math.min(20, Math.round(input.totalBeds || 2)));
  const traceLabel = `residents:rename-room:${propertyId}`;
  startTrace(traceLabel);

  try {
    const { data: existingTarget, error: checkErr } = await supabase
      .from('rooms')
      .select('id')
      .eq('property_id', propertyId)
      .eq('room_number', cleanNext)
      .maybeSingle();

    if (checkErr && !isMissingSchemaError(checkErr)) {
      return fail(checkErr, 'Could not check target room name.');
    }
    if (existingTarget) {
      return fail(new Error(`Room "${cleanNext}" already exists in this PG.`));
    }

    const isAc = Boolean(input.isAc);
    const { data: updatedRoom, error: roomErr } = await supabase
      .from('rooms')
      .update({
        room_number: cleanNext,
        total_beds: cleanBeds,
        gender_type: input.genderType,
        is_ac: isAc,
      })
      .eq('property_id', propertyId)
      .eq('room_number', cleanOld)
      .select('id, property_id, room_number, total_beds, gender_type, is_ac')
      .maybeSingle();

    if (roomErr && !isMissingSchemaError(roomErr)) {
      return fail(roomErr, 'Could not rename room.');
    }

    let saved: RoomDefinition = (updatedRoom as RoomDefinition | null) ?? {
      property_id: propertyId,
      room_number: cleanNext,
      total_beds: cleanBeds,
      gender_type: input.genderType,
      is_ac: isAc,
    };

    if (!updatedRoom && !isMissingSchemaError(roomErr)) {
      const { data: inserted } = await supabase
        .from('rooms')
        .upsert(saved, { onConflict: 'property_id,room_number' })
        .select('id, property_id, room_number, total_beds, gender_type, is_ac')
        .maybeSingle();
      if (inserted) saved = inserted as RoomDefinition;
    }

    const { error: resUpdateErr } = await supabase
      .from('residents')
      .update({ room_number: cleanNext })
      .eq('property_id', propertyId)
      .eq('room_number', cleanOld);

    if (resUpdateErr) {
      return fail(
        resUpdateErr,
        'Room renamed, but failed to update resident room labels.'
      );
    }

    const existingLocal = await readLocalRooms(propertyId);
    const nextLocal = existingLocal.filter(
      (r) =>
        normalizeRoomCode(r.room_number).toLowerCase() !==
          cleanOld.toLowerCase() &&
        normalizeRoomCode(r.room_number).toLowerCase() !==
          cleanNext.toLowerCase()
    );
    nextLocal.push({ ...saved, room_number: cleanNext, total_beds: cleanBeds });
    await writeLocalRooms(propertyId, nextLocal);

    return ok({ ...saved, room_number: cleanNext, total_beds: cleanBeds });
  } catch (err) {
    return fail(err, 'Could not rename room.');
  } finally {
    endTrace(traceLabel);
  }
}
