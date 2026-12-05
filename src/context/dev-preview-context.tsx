import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { router, useSegments } from 'expo-router';

import { useAuth } from '@/context/auth-context';
import { useProperty } from '@/context/property-context';
import { useToast } from '@/context/toast-context';
import { isDeveloperAccessAllowed } from '@/lib/dev-tasks';
import {
  isDevPreviewRouteSegment,
  isWardenPreviewRouteSegment,
  SHARED_AUTH_ROUTES,
} from '@/lib/navigation-guards';
import { supabase } from '@/lib/supabase';

export type DevPreviewPersona = 'resident' | 'warden';

export interface DevPreviewResidentOption {
  id: string;
  full_name: string;
  room_number: string;
  bed_label: string | null;
  property_id: string;
}

interface DevPreviewContextType {
  /** True only for allowlisted developer/admin accounts signed in as owner. */
  canUseDevPreview: boolean;
  /** True while admin has explicitly activated cross-role preview mode. */
  devPreviewActive: boolean;
  /** True when currently viewing a Resident/Warden/Join preview screen in read-only mode. */
  isReadOnlyPreview: boolean;
  /** Persona currently being previewed ('resident' or 'warden'). */
  previewPersona: DevPreviewPersona | null;
  /** Active residents in the currently selected PG available for preview. */
  previewResidents: DevPreviewResidentOption[];
  loadingPreviewResidents: boolean;
  /** Currently selected resident for live resident-screen preview. */
  selectedPreviewResident: DevPreviewResidentOption | null;
  selectedPreviewResidentId: string | null;
  /** Currently selected property ID/name for preview context. */
  previewPropertyId: string | null;
  previewPropertyName: string | null;
  /** Fetches active residents for the currently selected PG (on demand). */
  refreshPreviewResidents: (force?: boolean) => Promise<void>;
  selectPreviewResident: (residentId: string | null) => void;
  /** Activates cross-role preview mode before navigating to a preview route. */
  startDevPreview: (persona: DevPreviewPersona) => void;
  /** Exits cross-role preview mode and optionally returns straight to /dev-monitor. */
  exitDevPreview: (navigateToMonitor?: boolean) => void;
}

const DevPreviewContext = createContext<DevPreviewContextType>({
  canUseDevPreview: false,
  devPreviewActive: false,
  isReadOnlyPreview: false,
  previewPersona: null,
  previewResidents: [],
  loadingPreviewResidents: false,
  selectedPreviewResident: null,
  selectedPreviewResidentId: null,
  previewPropertyId: null,
  previewPropertyName: null,
  refreshPreviewResidents: async () => {},
  selectPreviewResident: () => {},
  startDevPreview: () => {},
  exitDevPreview: () => {},
});

export function DevPreviewProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, profile } = useAuth();
  const { selectedPropertyId, selectedProperty } = useProperty();
  const segments = useSegments();
  const currentSegment = segments[0] as string | undefined;

  const canUseDevPreview =
    profile?.role === 'owner' && isDeveloperAccessAllowed(user?.email);

  const [devPreviewActive, setDevPreviewActive] = useState(false);
  const [requestedPersona, setRequestedPersona] =
    useState<DevPreviewPersona | null>(null);
  const [residentCache, setResidentCache] = useState<{
    propertyId: string | null;
    items: DevPreviewResidentOption[];
  }>({ propertyId: null, items: [] });
  const [loadingPreviewResidents, setLoadingPreviewResidents] = useState(false);
  const [selectedResidentByProperty, setSelectedResidentByProperty] = useState<{
    propertyId: string | null;
    residentId: string | null;
  }>({ propertyId: null, residentId: null });

  const loadedPropertyIdRef = useRef<string | null>(null);
  const hasEnteredPreviewRouteRef = useRef(false);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Reset internal refs and state asynchronously when developer access is lost.
  useEffect(() => {
    if (canUseDevPreview) return;
    loadedPropertyIdRef.current = null;
    hasEnteredPreviewRouteRef.current = false;
    requestSeqRef.current += 1;
    const timer = setTimeout(() => {
      if (!mountedRef.current) return;
      setDevPreviewActive(false);
      setRequestedPersona(null);
      setResidentCache({ propertyId: null, items: [] });
      setSelectedResidentByProperty({ propertyId: null, residentId: null });
      setLoadingPreviewResidents(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [canUseDevPreview]);

  // Auto-exit preview mode when the admin navigates back to any owner/dev screen
  // (e.g., via hardware back button to /dev-monitor or /owner-tabs).
  // Wait until at least one preview route has mounted before auto-exiting so the
  // transition out of /dev-monitor is never prematurely cancelled.
  useEffect(() => {
    if (!devPreviewActive || !currentSegment) return;
    const staysInPreview =
      isDevPreviewRouteSegment(currentSegment) ||
      (SHARED_AUTH_ROUTES as readonly string[]).includes(currentSegment);
    if (staysInPreview) {
      hasEnteredPreviewRouteRef.current = true;
      return;
    }
    if (!hasEnteredPreviewRouteRef.current) return;
    hasEnteredPreviewRouteRef.current = false;
    const timer = setTimeout(() => {
      if (!mountedRef.current) return;
      setDevPreviewActive(false);
      setRequestedPersona(null);
    }, 0);
    return () => clearTimeout(timer);
  }, [devPreviewActive, currentSegment]);

  // Clear loaded property ref when active PG changes so next load fetches the new PG.
  useEffect(() => {
    if (!canUseDevPreview) return;
    if (
      loadedPropertyIdRef.current &&
      loadedPropertyIdRef.current !== selectedPropertyId
    ) {
      loadedPropertyIdRef.current = null;
    }
  }, [canUseDevPreview, selectedPropertyId]);

  const refreshPreviewResidents = useCallback(
    async (force = false) => {
      if (!canUseDevPreview || !selectedPropertyId) {
        if (mountedRef.current) {
          setResidentCache({ propertyId: null, items: [] });
          setSelectedResidentByProperty({ propertyId: null, residentId: null });
          setLoadingPreviewResidents(false);
        }
        return;
      }

      if (!force && loadedPropertyIdRef.current === selectedPropertyId) {
        return;
      }

      const seq = ++requestSeqRef.current;
      if (mountedRef.current) {
        setLoadingPreviewResidents(true);
      }

      try {
        const { data, error } = await supabase
          .from('residents')
          .select('id, full_name, room_number, bed_label, property_id')
          .eq('property_id', selectedPropertyId)
          .eq('is_active', true)
          .order('room_number', { ascending: true })
          .order('full_name', { ascending: true })
          .limit(200);

        if (!mountedRef.current || seq !== requestSeqRef.current) return;
        if (error) {
          console.warn(
            '[DevPreview] Failed to load preview residents:',
            error.message
          );
          return;
        }

        const rows = (data ?? []) as DevPreviewResidentOption[];
        loadedPropertyIdRef.current = selectedPropertyId;
        setResidentCache({ propertyId: selectedPropertyId, items: rows });
        setSelectedResidentByProperty((prev) => {
          if (
            prev.propertyId === selectedPropertyId &&
            prev.residentId &&
            rows.some((r) => r.id === prev.residentId)
          ) {
            return prev;
          }
          return {
            propertyId: selectedPropertyId,
            residentId: rows[0]?.id ?? null,
          };
        });
      } finally {
        if (mountedRef.current && seq === requestSeqRef.current) {
          setLoadingPreviewResidents(false);
        }
      }
    },
    [canUseDevPreview, selectedPropertyId]
  );

  const selectPreviewResident = useCallback(
    (residentId: string | null) => {
      if (!canUseDevPreview) return;
      setSelectedResidentByProperty({
        propertyId: selectedPropertyId,
        residentId,
      });
    },
    [canUseDevPreview, selectedPropertyId]
  );

  const startDevPreview = useCallback(
    (persona: DevPreviewPersona) => {
      if (!canUseDevPreview) return;
      hasEnteredPreviewRouteRef.current = false;
      setDevPreviewActive(true);
      setRequestedPersona(persona);
    },
    [canUseDevPreview]
  );

  const exitDevPreview = useCallback((navigateToMonitor = true) => {
    hasEnteredPreviewRouteRef.current = false;
    setDevPreviewActive(false);
    setRequestedPersona(null);
    if (navigateToMonitor) {
      router.replace('/dev-monitor');
    }
  }, []);

  const previewResidents = useMemo(
    () =>
      canUseDevPreview && residentCache.propertyId === selectedPropertyId
        ? residentCache.items
        : [],
    [canUseDevPreview, residentCache, selectedPropertyId]
  );

  const selectedPreviewResidentId =
    canUseDevPreview &&
    selectedResidentByProperty.propertyId === selectedPropertyId
      ? selectedResidentByProperty.residentId
      : null;

  const selectedPreviewResident = useMemo(
    () =>
      previewResidents.find((r) => r.id === selectedPreviewResidentId) ?? null,
    [previewResidents, selectedPreviewResidentId]
  );

  const effectivePreviewPersona: DevPreviewPersona | null =
    !canUseDevPreview || !devPreviewActive
      ? null
      : isWardenPreviewRouteSegment(currentSegment)
        ? 'warden'
        : isDevPreviewRouteSegment(currentSegment)
          ? 'resident'
          : requestedPersona;

  const isReadOnlyPreview =
    canUseDevPreview &&
    devPreviewActive &&
    (isDevPreviewRouteSegment(currentSegment) ||
      (typeof currentSegment === 'string' &&
        (SHARED_AUTH_ROUTES as readonly string[]).includes(currentSegment)));

  const value = useMemo<DevPreviewContextType>(
    () => ({
      canUseDevPreview,
      devPreviewActive: canUseDevPreview && devPreviewActive,
      isReadOnlyPreview,
      previewPersona: effectivePreviewPersona,
      previewResidents,
      loadingPreviewResidents: canUseDevPreview && loadingPreviewResidents,
      selectedPreviewResident,
      selectedPreviewResidentId,
      previewPropertyId: canUseDevPreview ? selectedPropertyId : null,
      previewPropertyName: canUseDevPreview
        ? (selectedProperty?.name ?? null)
        : null,
      refreshPreviewResidents,
      selectPreviewResident,
      startDevPreview,
      exitDevPreview,
    }),
    [
      canUseDevPreview,
      devPreviewActive,
      isReadOnlyPreview,
      effectivePreviewPersona,
      previewResidents,
      loadingPreviewResidents,
      selectedPreviewResident,
      selectedPreviewResidentId,
      selectedPropertyId,
      selectedProperty?.name,
      refreshPreviewResidents,
      selectPreviewResident,
      startDevPreview,
      exitDevPreview,
    ]
  );

  return (
    <DevPreviewContext.Provider value={value}>
      {children}
    </DevPreviewContext.Provider>
  );
}

export function useDevPreview() {
  return useContext(DevPreviewContext);
}

/**
 * Returns a callback that intercepts write mutations during admin read-only preview.
 * Returns `true` when the action was blocked (caller should immediately `return`).
 */
export function useDevPreviewReadOnlyGuard() {
  const { isReadOnlyPreview } = useDevPreview();
  const { showToast } = useToast();

  return useCallback(
    (actionLabel?: string): boolean => {
      if (!isReadOnlyPreview) return false;
      showToast(
        actionLabel
          ? `Preview mode: ${actionLabel} is read-only.`
          : 'Preview mode — actions are read-only.'
      );
      return true;
    },
    [isReadOnlyPreview, showToast]
  );
}
