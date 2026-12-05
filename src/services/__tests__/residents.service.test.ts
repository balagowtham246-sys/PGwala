import AsyncStorage from '@react-native-async-storage/async-storage';

import { resetPerfMonitor } from '@/lib/perf-monitor';
import { clearQueryCache } from '@/lib/query-cache';
import { supabase } from '@/lib/supabase';
import {
  checkoutResident,
  fetchResidentProfile,
  fetchRoomsWithOccupancy,
  updateResidentWithLock,
} from '../residents.service';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: jest.fn(),
    rpc: jest.fn(),
    channel: jest.fn(),
    removeChannel: jest.fn(),
  },
}));

const mockedFrom = supabase.from as jest.Mock;

describe('residents.service', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    resetPerfMonitor();
    await clearQueryCache();
    await AsyncStorage.clear();
  });

  describe('fetchRoomsWithOccupancy', () => {
    it('computes free vs occupied bed counts and respects excludeResidentId and gender compatibility', async () => {
      mockedFrom.mockImplementation((table: string) => {
        if (table === 'rooms') {
          return {
            select: () => ({
              eq: jest.fn().mockResolvedValue({
                data: [
                  {
                    id: 'room-101',
                    property_id: 'prop-1',
                    room_number: '101',
                    total_beds: 3,
                    gender_type: 'boys',
                  },
                  {
                    id: 'room-102',
                    property_id: 'prop-1',
                    room_number: '102',
                    total_beds: 2,
                    gender_type: 'girls',
                  },
                  {
                    id: 'room-103',
                    property_id: 'prop-1',
                    room_number: '103',
                    total_beds: 2,
                    gender_type: 'coed',
                  },
                ],
                error: null,
              }),
            }),
          };
        }

        if (table === 'residents') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: jest.fn().mockResolvedValue({
                    data: [
                      {
                        id: 'res-1',
                        property_id: 'prop-1',
                        full_name: 'Arjun',
                        room_number: '101',
                        bed_label: 'Bed 1',
                        phone_number: '9876543210',
                        gender: 'male',
                        is_active: true,
                      },
                      {
                        id: 'res-2',
                        property_id: 'prop-1',
                        full_name: 'Vikram',
                        room_number: '101',
                        bed_label: 'Bed 3',
                        phone_number: '9876543211',
                        gender: 'male',
                        is_active: true,
                      },
                      {
                        id: 'res-3',
                        property_id: 'prop-1',
                        full_name: 'Ananya',
                        room_number: '102',
                        bed_label: 'Bed 1',
                        phone_number: '9876543212',
                        gender: 'female',
                        is_active: true,
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }

        throw new Error(`Unexpected table: ${table}`);
      });

      // 1. Check baseline counts for a female resident on a co-ed property
      const res = await fetchRoomsWithOccupancy('prop-1', {
        residentGender: 'female',
        propertyGender: 'coed',
      });

      expect(res.ok).toBe(true);
      if (res.ok) {
        const room101 = res.data.find((r) => r.roomNumber === '101')!;
        const room102 = res.data.find((r) => r.roomNumber === '102')!;
        const room103 = res.data.find((r) => r.roomNumber === '103')!;

        expect(room101.totalBeds).toBe(3);
        expect(room101.occupiedBeds).toBe(2);
        expect(room101.freeBeds).toBe(1);
        expect(room101.isGenderAllowed).toBe(false);
        expect(room101.beds[0]).toEqual({
          bedLabel: 'Bed 1',
          isFree: false,
          occupiedBy: { id: 'res-1', fullName: 'Arjun' },
        });
        expect(room101.beds[1]).toEqual({
          bedLabel: 'Bed 2',
          isFree: true,
          occupiedBy: null,
        });
        expect(room101.beds[2]).toEqual({
          bedLabel: 'Bed 3',
          isFree: false,
          occupiedBy: { id: 'res-2', fullName: 'Vikram' },
        });

        expect(room102.totalBeds).toBe(2);
        expect(room102.occupiedBeds).toBe(1);
        expect(room102.freeBeds).toBe(1);
        expect(room102.isGenderAllowed).toBe(true);

        expect(room103.totalBeds).toBe(2);
        expect(room103.occupiedBeds).toBe(0);
        expect(room103.freeBeds).toBe(2);
        expect(room103.isGenderAllowed).toBe(true);
      }

      // 2. Check excludeResidentId frees the excluded resident's own bed
      const excludedRes = await fetchRoomsWithOccupancy('prop-1', {
        residentGender: 'male',
        propertyGender: 'coed',
        excludeResidentId: 'res-1',
      });

      expect(excludedRes.ok).toBe(true);
      if (excludedRes.ok) {
        const room101 = excludedRes.data.find((r) => r.roomNumber === '101')!;
        expect(room101.occupiedBeds).toBe(1);
        expect(room101.freeBeds).toBe(2);
        expect(room101.beds[0].isFree).toBe(true);
        expect(room101.beds[0].occupiedBy).toBeNull();
        expect(room101.isGenderAllowed).toBe(true);
      }
    });

    it('inherits propertyGender when a room is marked coed on a girls or boys property', async () => {
      mockedFrom.mockImplementation((table: string) => {
        if (table === 'rooms') {
          return {
            select: () => ({
              eq: jest.fn().mockResolvedValue({
                data: [
                  {
                    id: 'room-201',
                    property_id: 'prop-girls',
                    room_number: '201',
                    total_beds: 2,
                    gender_type: 'coed',
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === 'residents') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: jest.fn().mockResolvedValue({ data: [], error: null }),
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const res = await fetchRoomsWithOccupancy('prop-girls', {
        residentGender: 'male',
        propertyGender: 'girls',
      });

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data).toHaveLength(1);
        expect(res.data[0].genderType).toBe('girls');
        expect(res.data[0].isGenderAllowed).toBe(false);
      }
    });
  });

  describe('updateResidentWithLock', () => {
    it('returns stale when updated_at in database does not match loadedUpdatedAt', async () => {
      const updateSpy = jest.fn();

      mockedFrom.mockImplementation((table: string) => {
        if (table === 'residents') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: {
                    id: 'res-1',
                    updated_at: '2026-11-19T12:30:00Z',
                  },
                  error: null,
                }),
              }),
            }),
            update: updateSpy,
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const res = await updateResidentWithLock(
        'res-1',
        'prop-1',
        '2026-11-19T10:00:00Z',
        { notes: 'Updated note' }
      );

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.status).toBe('stale');
      }
      expect(updateSpy).not.toHaveBeenCalled();
    });

    it('returns bed_taken when target bed is already occupied by another resident', async () => {
      const updateSpy = jest.fn();

      mockedFrom.mockImplementation((table: string) => {
        if (table === 'rooms') {
          return {
            select: () => ({
              eq: jest.fn().mockResolvedValue({
                data: [
                  {
                    id: 'room-101',
                    property_id: 'prop-1',
                    room_number: '101',
                    total_beds: 2,
                    gender_type: 'boys',
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === 'residents') {
          return {
            select: (cols: string) => {
              if (cols === 'id, updated_at') {
                return {
                  eq: () => ({
                    maybeSingle: jest.fn().mockResolvedValue({
                      data: {
                        id: 'res-1',
                        updated_at: '2026-11-19T10:00:00Z',
                      },
                      error: null,
                    }),
                  }),
                };
              }
              return {
                eq: () => ({
                  eq: () => ({
                    order: jest.fn().mockResolvedValue({
                      data: [
                        {
                          id: 'res-1',
                          property_id: 'prop-1',
                          full_name: 'Arjun',
                          room_number: '101',
                          bed_label: 'Bed 1',
                          phone_number: '9876543210',
                          gender: 'male',
                          is_active: true,
                        },
                        {
                          id: 'res-2',
                          property_id: 'prop-1',
                          full_name: 'Karthik',
                          room_number: '101',
                          bed_label: 'Bed 2',
                          phone_number: '9876543219',
                          gender: 'male',
                          is_active: true,
                        },
                      ],
                      error: null,
                    }),
                  }),
                }),
              };
            },
            update: updateSpy,
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const res = await updateResidentWithLock(
        'res-1',
        'prop-1',
        '2026-11-19T10:00:00Z',
        {
          room_number: '101',
          bed_label: 'Bed 2',
          gender: 'male',
        }
      );

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.status).toBe('bed_taken');
        if (res.data.status === 'bed_taken') {
          expect(res.data.message).toContain('Karthik');
        }
      }
      expect(updateSpy).not.toHaveBeenCalled();
    });

    it('returns saved with new updatedAt when lock matches and target bed is free', async () => {
      const updateEqMock = jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: { id: 'res-1', updated_at: '2026-11-19T11:00:00Z' },
              error: null,
            }),
          }),
        }),
      });

      mockedFrom.mockImplementation((table: string) => {
        if (table === 'rooms') {
          return {
            select: () => ({
              eq: jest.fn().mockResolvedValue({
                data: [
                  {
                    id: 'room-101',
                    property_id: 'prop-1',
                    room_number: '101',
                    total_beds: 2,
                    gender_type: 'boys',
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === 'residents') {
          return {
            select: (cols: string) => {
              if (cols === 'id, updated_at') {
                return {
                  eq: () => ({
                    maybeSingle: jest.fn().mockResolvedValue({
                      data: {
                        id: 'res-1',
                        updated_at: '2026-11-19T10:00:00Z',
                      },
                      error: null,
                    }),
                  }),
                };
              }
              return {
                eq: () => ({
                  eq: () => ({
                    order: jest.fn().mockResolvedValue({
                      data: [
                        {
                          id: 'res-1',
                          property_id: 'prop-1',
                          full_name: 'Arjun',
                          room_number: '101',
                          bed_label: 'Bed 1',
                          phone_number: '9876543210',
                          gender: 'male',
                          is_active: true,
                        },
                      ],
                      error: null,
                    }),
                  }),
                }),
              };
            },
            update: jest.fn().mockReturnValue({
              eq: updateEqMock,
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const res = await updateResidentWithLock(
        'res-1',
        'prop-1',
        '2026-11-19T10:00:00Z',
        {
          room_number: '101',
          bed_label: 'Bed 2',
          gender: 'male',
        }
      );

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data).toEqual({
          status: 'saved',
          updatedAt: '2026-11-19T11:00:00Z',
        });
      }
    });
  });

  describe('checkoutResident', () => {
    it('marks resident inactive with left_at and creates final charge when generateFinalBill is true', async () => {
      const insertChargeMock = jest.fn().mockResolvedValue({ error: null });
      const residentUpdateEqMock = jest.fn().mockResolvedValue({ error: null });
      const residentUpdateMock = jest.fn().mockReturnValue({
        eq: residentUpdateEqMock,
      });

      mockedFrom.mockImplementation((table: string) => {
        if (table === 'charges') {
          return { insert: insertChargeMock };
        }
        if (table === 'residents') {
          return { update: residentUpdateMock };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const res = await checkoutResident({
        residentId: 'res-1',
        propertyId: 'prop-1',
        leavingDateIso: '2026-11-19',
        generateFinalBill: true,
        finalBillPaise: 506700,
      });

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.finalBillCreated).toBe(true);
      }

      expect(insertChargeMock).toHaveBeenCalledWith({
        property_id: 'prop-1',
        resident_id: 'res-1',
        category: 'rent',
        amount_paise: 506700,
        rent_amount_paise: 506700,
        wm_amount_paise: 0,
        status: 'outstanding',
        billing_period_start: '2026-11-01',
        due_date: '2026-11-19',
      });

      expect(residentUpdateMock).toHaveBeenCalledWith({
        is_active: false,
        left_at: '2026-11-19',
      });
      expect(residentUpdateEqMock).toHaveBeenCalledWith('id', 'res-1');
    });

    it('marks resident inactive without creating charge when generateFinalBill is false', async () => {
      const insertChargeMock = jest.fn();
      const residentUpdateEqMock = jest.fn().mockResolvedValue({ error: null });
      const residentUpdateMock = jest.fn().mockReturnValue({
        eq: residentUpdateEqMock,
      });

      mockedFrom.mockImplementation((table: string) => {
        if (table === 'charges') {
          return { insert: insertChargeMock };
        }
        if (table === 'residents') {
          return { update: residentUpdateMock };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const res = await checkoutResident({
        residentId: 'res-2',
        propertyId: 'prop-1',
        leavingDateIso: '2026-11-19',
        generateFinalBill: false,
        finalBillPaise: 0,
      });

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.finalBillCreated).toBe(false);
      }
      expect(insertChargeMock).not.toHaveBeenCalled();
      expect(residentUpdateMock).toHaveBeenCalledWith({
        is_active: false,
        left_at: '2026-11-19',
      });
      expect(residentUpdateEqMock).toHaveBeenCalledWith('id', 'res-2');
    });

    it('releases active washing machines and clears pending requests when checking out a resident', async () => {
      const wmSelectMock = jest.fn().mockResolvedValue({
        data: [{ id: 'wm-1' }],
        error: null,
      });
      const wmEqStatusMock = jest.fn().mockReturnValue({ select: wmSelectMock });
      const wmEqResidentMock = jest.fn().mockReturnValue({ eq: wmEqStatusMock });
      const wmEqPropMock = jest.fn().mockReturnValue({ eq: wmEqResidentMock });
      const wmUpdateMock = jest.fn().mockReturnValue({ eq: wmEqPropMock });

      const wmReqEqStatusMock = jest.fn().mockResolvedValue({ error: null });
      const wmReqEqResidentMock = jest.fn().mockReturnValue({ eq: wmReqEqStatusMock });
      const wmReqEqPropMock = jest.fn().mockReturnValue({ eq: wmReqEqResidentMock });
      const wmReqUpdateMock = jest.fn().mockReturnValue({ eq: wmReqEqPropMock });

      const residentUpdateEqMock = jest.fn().mockResolvedValue({ error: null });
      const residentUpdateMock = jest.fn().mockReturnValue({
        eq: residentUpdateEqMock,
      });

      mockedFrom.mockImplementation((table: string) => {
        if (table === 'washing_machines') {
          return { update: wmUpdateMock };
        }
        if (table === 'washing_machine_requests') {
          return { update: wmReqUpdateMock };
        }
        if (table === 'residents') {
          return { update: residentUpdateMock };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const res = await checkoutResident({
        residentId: 'res-wm',
        propertyId: 'prop-1',
        leavingDateIso: '2026-11-21',
        generateFinalBill: false,
        finalBillPaise: 0,
      });

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.releasedMachinesCount).toBe(1);
      }
      expect(wmUpdateMock).toHaveBeenCalledWith({
        status: 'free',
        current_resident_id: null,
        started_at: null,
      });
      expect(wmReqUpdateMock).toHaveBeenCalledWith({ status: 'rejected' });
      expect(supabase.rpc).toHaveBeenCalledWith('invalidate_resident_push_tokens', {
        p_property_id: 'prop-1',
        p_resident_id: 'res-wm',
      });
    });

    it('uses checkout_resident_atomic RPC when available for single-roundtrip atomic checkout', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: {
          success: true,
          final_bill_created: true,
          released_machines_count: 1,
        },
        error: null,
      });

      const res = await checkoutResident({
        residentId: 'res-atomic',
        propertyId: 'prop-1',
        leavingDateIso: '2026-12-15',
        generateFinalBill: true,
        finalBillPaise: 400000,
      });

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data).toEqual({
          finalBillCreated: true,
          releasedMachinesCount: 1,
        });
      }
      expect(supabase.rpc).toHaveBeenCalledWith('checkout_resident_atomic', {
        p_property_id: 'prop-1',
        p_resident_id: 'res-atomic',
        p_leaving_date: '2026-12-15',
        p_generate_final_bill: true,
        p_final_bill_paise: 400000,
      });
      expect(mockedFrom).not.toHaveBeenCalled();
    });
  });

  describe('fetchResidentProfile', () => {
    it('subtracts active payment_allocations from pendingDuesPaise and preserves >7-day home leave status', async () => {
      mockedFrom.mockImplementation((table: string) => {
        if (table === 'residents') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: {
                    id: 'res-profile-1',
                    property_id: 'prop-1',
                    profile_id: 'user-1',
                    full_name: 'Kiran',
                    room_number: '101',
                    bed_label: 'Bed 1',
                    phone_number: '9876543210',
                    gender: 'male',
                    joining_date: '2026-01-01',
                    left_at: null,
                    monthly_rent_paise: 800000,
                    deposit_paise: 1000000,
                    emergency_contact: null,
                    notes: null,
                    is_active: true,
                    updated_at: '2026-12-01T00:00:00Z',
                    created_at: '2026-01-01T00:00:00Z',
                    meal_opt_in: true,
                    property: { id: 'prop-1', name: 'Alpha PG', gender_type: 'boys' },
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'charges') {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: jest.fn().mockResolvedValue({
                    data: [
                      {
                        id: 'chg-part',
                        category: 'rent',
                        amount_paise: 800000,
                        status: 'outstanding',
                        billing_period_start: '2026-12-01',
                        due_date: '2026-12-05',
                        payment_allocations: [
                          { settled_amount_paise: 500000, status: 'active' },
                          { settled_amount_paise: 100000, status: 'reversed' },
                        ],
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'movement_logs') {
          return {
            select: () => ({
              eq: () => ({
                gte: () => ({
                  order: () => ({
                    limit: jest.fn().mockResolvedValue({ data: [], error: null }),
                  }),
                }),
                order: () => ({
                  limit: jest.fn().mockResolvedValue({
                    data: [
                      {
                        id: 'log-old-leave',
                        direction: 'OUT',
                        event_time: '2026-11-20T08:00:00.000Z',
                        purpose: 'Home Visit',
                        expected_return_time: 'Returns 15 Dec',
                        expected_return_date: '2026-12-15',
                        food_required: false,
                        note: null,
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'complaints') {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: jest.fn().mockResolvedValue({ data: [], error: null }),
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const res = await fetchResidentProfile('res-profile-1');
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.pendingDuesPaise).toBe(300000);
        expect(res.data.gateStatus).toBe('OUT');
        expect(res.data.dinnerRegisteredToday).toBe(false);
        expect(res.data.dinnerStatusLabel).toContain('2026-12-15');
      }
    });
  });

  describe('room code normalization & deduplication', () => {
    it('merges "Room D" definitions with existing residents in "D" without duplication', async () => {
      mockedFrom.mockImplementation((table: string) => {
        if (table === 'rooms') {
          return {
            select: () => ({
              eq: jest.fn().mockResolvedValue({
                data: [
                  {
                    id: 'room-dup-d',
                    property_id: 'prop-1',
                    room_number: 'Room D',
                    total_beds: 4,
                    gender_type: 'boys',
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === 'residents') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: jest.fn().mockResolvedValue({
                    data: [
                      {
                        id: 'res-d1',
                        property_id: 'prop-1',
                        full_name: 'Balagowtham',
                        room_number: 'D',
                        bed_label: 'Bed 1',
                        phone_number: '9876543210',
                        gender: 'male',
                        is_active: true,
                      },
                      {
                        id: 'res-d2',
                        property_id: 'prop-1',
                        full_name: 'Naveen',
                        room_number: 'D',
                        bed_label: 'Bed 2',
                        phone_number: '9876543211',
                        gender: 'male',
                        is_active: true,
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const res = await fetchRoomsWithOccupancy('prop-1', {
        residentGender: 'male',
        propertyGender: 'boys',
      });

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data).toHaveLength(1);
        expect(res.data[0].roomNumber).toBe('D');
        expect(res.data[0].totalBeds).toBe(4);
        expect(res.data[0].occupiedBeds).toBe(2);
        expect(res.data[0].freeBeds).toBe(2);
      }
    });
  });
});
