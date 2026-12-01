import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { trackEvent } from '@/lib/analytics';
import { invokeEdgeFunction } from '@/lib/edge-functions';
import { endTrace, recordRoundTrip, startTrace } from '@/lib/perf-monitor';
import { queryKeys } from '@/lib/query-keys';
import { broadcastPropertySync } from '@/lib/realtime-sync';
import { supabase } from '@/lib/supabase';
import { ResidentGender } from '@/lib/ux-utils';
import { markBedReservationConverted } from '@/services/bed-reservations.service';
import { writeLocalResidentMeta } from '@/services/residents.service';
import { persistExtendedResidentFields } from '@/components/residents/resident-form-utils';

export interface ResidentAccountRpcResponse {
  success: boolean;
  message?: string;
  error?: string;
  resident_id?: string;
  profile_id?: string;
}

export interface CreateResidentInput {
  propertyId: string;
  fullName: string;
  roomNumber: string;
  bedLabel: string;
  phoneNumber: string;
  email: string;
  temporaryPassword: string;
  gender: ResidentGender;
  joiningDate: string;
  monthlyRentPaise?: number;
  depositPaise?: number;
  emergencyContact: string;
  sourceReservationId?: string | null;
}

export function useCreateResidentAccountMutation(
  broadcastPropertyId?: string
) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateResidentInput) => {
      const traceLabel = 'add-resident:create';
      startTrace(traceLabel);

      try {
        const { data: sessionData, error: sessionError } =
          await supabase.auth.getSession();
        if (sessionError) {
          throw new Error(
            `Authentication check failed: ${sessionError.message}`
          );
        }

        let activeSession = sessionData?.session ?? null;
        const isExpiringSoon =
          !activeSession?.expires_at ||
          activeSession.expires_at * 1000 < Date.now() + 60_000;

        if (!activeSession || isExpiringSoon) {
          const { data: refreshedData, error: refreshError } =
            await supabase.auth.refreshSession();
          if (refreshError || !refreshedData?.session) {
            throw new Error(
              'Your login session has expired. Please sign out and sign in again.'
            );
          }
          activeSession = refreshedData.session;
        }

        if (!activeSession?.user?.id || !activeSession.access_token) {
          throw new Error(
            'No active authenticated owner session found. Please sign in again.'
          );
        }

        // Invoke the protected create-resident Edge Function (strictly online)
        const edgeData = await invokeEdgeFunction<{
          success: boolean;
          resident_id?: string;
          id?: string;
          full_name?: string;
          room_number?: string;
          email?: string;
          error?: string;
        }>('create-resident', {
          property_id: input.propertyId,
          full_name: input.fullName,
          room_number: input.roomNumber,
          phone_number: input.phoneNumber,
          email: input.email,
          temporary_password: input.temporaryPassword,
          gender: input.gender,
          joining_date: input.joiningDate,
          monthly_rent_paise: input.monthlyRentPaise,
          deposit_paise: input.depositPaise,
          ...(input.bedLabel ? { bed_label: input.bedLabel } : {}),
          ...(input.emergencyContact
            ? { emergency_contact: input.emergencyContact }
            : {}),
        });
        recordRoundTrip(traceLabel);

        if (!edgeData || !edgeData.success) {
          throw new Error(
            edgeData?.error || 'Failed to create resident account.'
          );
        }

        const createdResidentId = edgeData.resident_id || edgeData.id || '';

        if (createdResidentId) {
          await persistExtendedResidentFields(createdResidentId, {
            gender: input.gender,
            joining_date: input.joiningDate,
            monthly_rent_paise: input.monthlyRentPaise,
            deposit_paise: input.depositPaise,
            ...(input.bedLabel ? { bed_label: input.bedLabel } : {}),
            ...(input.emergencyContact
              ? { emergency_contact: input.emergencyContact }
              : {}),
          });
          await writeLocalResidentMeta(createdResidentId, {
            bed_label: input.bedLabel || null,
            gender: input.gender,
            joining_date: input.joiningDate,
            deposit_paise: input.depositPaise,
            emergency_contact: input.emergencyContact || null,
          });
          if (input.sourceReservationId) {
            await markBedReservationConverted(
              input.sourceReservationId,
              createdResidentId
            );
          }
        }

        return { edgeData, createdResidentId };
      } finally {
        endTrace(traceLabel);
      }
    },
    onSuccess: async () => {
      broadcastPropertySync('residents', broadcastPropertyId);
      trackEvent('resident_added', { source: 'owner_form' });
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.residents.all }),
        qc.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
        qc.invalidateQueries({ queryKey: queryKeys.billing.all }),
        qc.invalidateQueries({ queryKey: queryKeys.movement.all }),
      ]);
    },
  });
}

export function useLinkedResidentProfileQuery(profileId?: string | null) {
  return useQuery<{ id: string; full_name: string } | null>({
    queryKey: ['residents', 'linkedProfile', profileId ?? ''],
    enabled: Boolean(profileId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name')
        .eq('id', profileId!)
        .maybeSingle();
      if (error) throw error;
      return (data as { id: string; full_name: string } | null) ?? null;
    },
  });
}

export function useResidentUpdatedAtFallbackQuery(
  residentId?: string | null,
  hasUpdatedAt?: boolean
) {
  return useQuery<string | null>({
    queryKey: ['residents', 'updatedAtFallback', residentId ?? ''],
    enabled: Boolean(residentId && !hasUpdatedAt),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('residents')
        .select('id, updated_at')
        .eq('id', residentId!)
        .maybeSingle();
      if (error) throw error;
      return (data as { updated_at?: string | null } | null)?.updated_at ?? null;
    },
  });
}

export function useLinkStudentAccountMutation(onLinked?: () => void) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (input: { residentId: string; email: string }) => {
      const { data, error } = await supabase.rpc('link_resident_profile', {
        p_resident_id: input.residentId,
        p_student_email: input.email,
      });
      if (error) throw error;
      const res = data as ResidentAccountRpcResponse | null;
      if (!res?.success) {
        throw new Error(res?.error || 'Failed to link resident account.');
      }
      return res;
    },
    onSuccess: () => {
      onLinked?.();
      void qc.invalidateQueries({ queryKey: queryKeys.residents.all });
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard.all });
    },
  });
}

export function useUnlinkStudentAccountMutation(onUnlinked?: () => void) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (residentId: string) => {
      const { data, error } = await supabase.rpc('unlink_resident_profile', {
        p_resident_id: residentId,
      });
      if (error) throw error;
      const res = data as ResidentAccountRpcResponse | null;
      if (!res?.success) {
        throw new Error(res?.error || 'Failed to unlink resident account.');
      }
      return res;
    },
    onSuccess: () => {
      onUnlinked?.();
      void qc.invalidateQueries({ queryKey: queryKeys.residents.all });
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard.all });
    },
  });
}
