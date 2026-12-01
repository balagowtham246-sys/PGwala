import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  AppState,
  Platform,
  Pressable,
  RefreshControl,
  SectionList,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { Href, router, useFocusEffect } from 'expo-router';
import { QrCode, Search, UserCheck, UserPlus, Users } from 'lucide-react-native';

import { BedMapView } from '@/components/residents/BedMapView';
import {
  FreeBedActionModal,
  FreeBedTarget,
  ReservedBedDetailModal,
} from '@/components/residents/BedReservationModal';
import { InviteQrModal } from '@/components/residents/InviteQrModal';
import { ResidentDirectoryRow } from '@/components/residents/ResidentDirectoryRow';
import {
  DuesFilter,
  GateStatusFilter,
  ResidentDirectoryToolbar,
} from '@/components/residents/ResidentDirectoryToolbar';
import {
  GenderFilter,
  ResidentFilterSheet,
} from '@/components/residents/ResidentFilterSheet';
import { FloatingActionPill } from '@/components/ui/floating-action-pill';
import { EmptyState, LoadingState, OwnerHeader } from '@/components/ui/owner';
import { OwnerTheme } from '@/constants/theme';
import { useProperty } from '@/context/property-context';
import { useToast } from '@/context/toast-context';
import {
  useActiveBedReservationsQuery,
  useCancelBedReservationMutation,
  useCreateBedReservationMutation,
  usePropertyRoomsQuery,
} from '@/hooks/use-bed-reservations';
import { useResidentsDirectoryQuery } from '@/hooks/use-residents';
import { triggerSelectionHaptic } from '@/lib/haptics';
import { buildVacancyShareMessage } from '@/lib/invite-utils';
import { queryKeys } from '@/lib/query-keys';
import { formatPropertyGenderLabel, sortRoomCodes } from '@/lib/ux-utils';
import { BedReservation } from '@/services/bed-reservations.service';
import {
  ResidentDirectoryItem,
  subscribePropertyResidentsRealtime,
} from '@/services/residents.service';

interface RoomGroup {
  roomNumber: string;
  data: ResidentDirectoryItem[];
}

export default function ResidentsDirectoryScreen() {
  const qc = useQueryClient();
  const { showToast } = useToast();
  const { selectedProperty, selectedPropertyId, loadingProperties } = useProperty();

  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [freeBedTarget, setFreeBedTarget] = useState<FreeBedTarget | null>(null);
  const [selectedReservation, setSelectedReservation] =
    useState<BedReservation | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<GateStatusFilter>('all');
  const [duesFilter, setDuesFilter] = useState<DuesFilter>('all');
  const [genderFilter, setGenderFilter] = useState<GenderFilter>('all');
  const [roomFilter, setRoomFilter] = useState<string>('all');
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [inviteQrVisible, setInviteQrVisible] = useState(false);

  const directoryQuery = useResidentsDirectoryQuery(selectedPropertyId);
  const roomsQuery = usePropertyRoomsQuery(
    selectedPropertyId,
    selectedProperty?.gender_type ?? undefined
  );
  const reservationsQuery = useActiveBedReservationsQuery(selectedPropertyId);
  const createReservationMutation = useCreateBedReservationMutation();
  const cancelReservationMutation = useCancelBedReservationMutation();

  const residents = useMemo(
    () => directoryQuery.data ?? [],
    [directoryQuery.data]
  );
  const rooms = useMemo(() => roomsQuery.data ?? [], [roomsQuery.data]);
  const reservations = useMemo(
    () => reservationsQuery.data ?? [],
    [reservationsQuery.data]
  );
  const loading =
    Boolean(selectedPropertyId) &&
    directoryQuery.isPending &&
    !directoryQuery.data;
  const mapLoading =
    Boolean(selectedPropertyId) &&
    (roomsQuery.isPending || directoryQuery.isPending) &&
    !roomsQuery.data;
  const errorMessage = directoryQuery.isError
    ? directoryQuery.error.message
    : null;

  const [isScreenFocused, setIsScreenFocused] = useState(true);
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      return () => setIsScreenFocused(false);
    }, [])
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      setIsAppActive(nextState === 'active');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!selectedPropertyId || !isScreenFocused || !isAppActive) return;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribePropertyResidentsRealtime(selectedPropertyId, () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void qc.invalidateQueries({
          queryKey: queryKeys.residents.directory(selectedPropertyId),
        });
        void qc.invalidateQueries({
          queryKey: queryKeys.residents.rooms(selectedPropertyId),
        });
        void qc.invalidateQueries({
          queryKey: queryKeys.residents.reservations(selectedPropertyId),
        });
      }, 300);
    });
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      unsubscribe();
    };
  }, [selectedPropertyId, isScreenFocused, isAppActive, qc]);

  const refetchDirectory = directoryQuery.refetch;
  const refetchRooms = roomsQuery.refetch;
  const refetchReservations = reservationsQuery.refetch;

  const handleRefresh = useCallback(() => {
    if (!selectedPropertyId) return;
    setManualRefreshing(true);
    void Promise.all([
      refetchDirectory(),
      refetchRooms(),
      refetchReservations(),
    ]).finally(() => setManualRefreshing(false));
  }, [selectedPropertyId, refetchDirectory, refetchRooms, refetchReservations]);

  const activeResidents = useMemo(
    () => residents.filter((r) => r.isActive !== false),
    [residents]
  );

  const availableRooms = useMemo(() => {
    const set = new Set<string>();
    for (const r of activeResidents) {
      if (r.roomNumber) set.add(r.roomNumber);
    }
    return Array.from(set).sort(sortRoomCodes);
  }, [activeResidents]);

  const effectiveRoomFilter = useMemo(() => {
    if (roomFilter === 'all') return 'all';
    return availableRooms.includes(roomFilter) ? roomFilter : 'all';
  }, [roomFilter, availableRooms]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (statusFilter !== 'all') count += 1;
    if (duesFilter !== 'all') count += 1;
    if (genderFilter !== 'all') count += 1;
    if (effectiveRoomFilter !== 'all') count += 1;
    return count;
  }, [statusFilter, duesFilter, genderFilter, effectiveRoomFilter]);

  const clearFiltersOnly = useCallback(() => {
    triggerSelectionHaptic();
    setStatusFilter('all');
    setDuesFilter('all');
    setGenderFilter('all');
    setRoomFilter('all');
  }, []);

  const clearAllFiltersAndSearch = useCallback(() => {
    triggerSelectionHaptic();
    setSearchQuery('');
    setStatusFilter('all');
    setDuesFilter('all');
    setGenderFilter('all');
    setRoomFilter('all');
  }, []);

  const quickCounts = useMemo(() => {
    let unpaid = 0;
    let outside = 0;
    let inside = 0;
    for (const r of activeResidents) {
      if (r.pendingDuesPaise > 0) unpaid += 1;
      if (r.gateStatus === 'OUT') outside += 1;
      else inside += 1;
    }
    return { all: activeResidents.length, unpaid, outside, inside };
  }, [activeResidents]);

  const filteredResidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const digitsQ = searchQuery.replace(/\D/g, '');

    return activeResidents.filter((resident) => {
      if (statusFilter !== 'all' && resident.gateStatus !== statusFilter) return false;
      if (duesFilter === 'pending' && resident.pendingDuesPaise <= 0) return false;
      if (duesFilter === 'clear' && resident.pendingDuesPaise > 0) return false;
      if (genderFilter !== 'all' && resident.gender !== genderFilter) return false;
      if (effectiveRoomFilter !== 'all' && resident.roomNumber !== effectiveRoomFilter) {
        return false;
      }

      if (q) {
        const nameMatch = resident.fullName.toLowerCase().includes(q);
        const roomMatch = resident.roomNumber.toLowerCase().includes(q);
        const bedMatch = (resident.bedLabel ?? '').toLowerCase().includes(q);
        const phoneLowerMatch = (resident.phoneNumber ?? '').toLowerCase().includes(q);
        const phoneDigitsMatch =
          digitsQ.length > 0 &&
          (resident.phoneNumber ?? '').replace(/\D/g, '').includes(digitsQ);
        if (
          !nameMatch &&
          !roomMatch &&
          !bedMatch &&
          !phoneLowerMatch &&
          !phoneDigitsMatch
        ) {
          return false;
        }
      }

      return true;
    });
  }, [
    activeResidents,
    searchQuery,
    statusFilter,
    duesFilter,
    genderFilter,
    effectiveRoomFilter,
  ]);

  const groupedRooms: RoomGroup[] = useMemo(() => {
    const byRoom = new Map<string, ResidentDirectoryItem[]>();
    for (const resident of filteredResidents) {
      const key = resident.roomNumber || 'Unassigned';
      const list = byRoom.get(key) ?? [];
      list.push(resident);
      byRoom.set(key, list);
    }

    return Array.from(byRoom.keys())
      .sort(sortRoomCodes)
      .map((roomNumber) => {
        const list = [...(byRoom.get(roomNumber) ?? [])].sort((a, b) => {
          if (a.bedLabel && b.bedLabel) {
            const bedCmp = sortRoomCodes(a.bedLabel, b.bedLabel);
            if (bedCmp !== 0) return bedCmp;
          }
          return a.fullName.localeCompare(b.fullName);
        });
        return { roomNumber, data: list };
      });
  }, [filteredResidents]);

  const openResidentProfile = useCallback((residentId: string) => {
    router.push({
      pathname: '/resident-profile',
      params: { id: residentId },
    } as Href);
  }, []);

  const handleOpenAddResidentForBed = useCallback(
    (roomNumber: string, bedLabel: string) => {
      router.push({
        pathname: '/add-resident',
        params: { roomNumber, bedLabel },
      } as Href);
    },
    []
  );

  const handlePressFreeBed = useCallback((roomNumber: string, bedLabel: string) => {
    setFreeBedTarget({ roomNumber, bedLabel });
  }, []);

  const handlePressReservedBed = useCallback((reservation: BedReservation) => {
    setSelectedReservation(reservation);
  }, []);

  const handleReserveBed = useCallback(
    async (input: {
      roomNumber: string;
      bedLabel: string;
      prospectName: string;
      phoneNumber: string;
      expectedJoinDate: string;
      tokenAdvancePaise: number;
    }) => {
      if (!selectedPropertyId) return;
      await createReservationMutation.mutateAsync({
        propertyId: selectedPropertyId,
        ...input,
      });
      setFreeBedTarget(null);
      showToast(
        `Reserved Room ${input.roomNumber} · ${input.bedLabel} for ${input.prospectName}.`
      );
    },
    [selectedPropertyId, createReservationMutation, showToast]
  );

  const handleConvertReservation = useCallback((reservation: BedReservation) => {
    const depositRupees =
      reservation.token_advance_paise > 0
        ? String(Math.round(reservation.token_advance_paise / 100))
        : '';
    router.push({
      pathname: '/add-resident',
      params: {
        roomNumber: reservation.room_number,
        bedLabel: reservation.bed_label,
        fullName: reservation.prospect_name,
        phoneNumber: reservation.phone_number,
        joiningDate: reservation.expected_join_date,
        ...(depositRupees ? { depositAmount: depositRupees } : {}),
        reservationId: reservation.id,
      },
    } as Href);
  }, []);

  const handleShareVacancy = useCallback(
    (summary: {
      freeBedsCount: number;
      vacatingBedsCount: number;
      roomHighlights: string[];
    }) => {
      const genderLabel = selectedProperty?.gender_type
        ? formatPropertyGenderLabel(selectedProperty.gender_type)
        : null;
      const message = buildVacancyShareMessage({
        propertyName: selectedProperty?.name || 'My PG',
        address: selectedProperty?.address ?? null,
        genderLabel,
        freeBedsCount: summary.freeBedsCount,
        vacatingBedsCount: summary.vacatingBedsCount,
        roomHighlights: summary.roomHighlights,
      });
      void Share.share({
        title: `Beds Available at ${selectedProperty?.name || 'My PG'}`,
        message,
      }).catch(() => {
        Alert.alert('Share Unavailable', 'Could not open share sheet on this device.');
      });
    },
    [selectedProperty]
  );

  const handleCancelReservation = useCallback(
    async (reservation: BedReservation) => {
      if (!selectedPropertyId) return;
      try {
        await cancelReservationMutation.mutateAsync({
          reservationId: reservation.id,
          propertyId: selectedPropertyId,
        });
        setSelectedReservation(null);
        showToast(
          `Cancelled reservation for Room ${reservation.room_number} · ${reservation.bed_label}.`
        );
      } catch (err: unknown) {
        Alert.alert(
          'Cancel Failed',
          err instanceof Error ? err.message : 'Could not cancel reservation.'
        );
      }
    },
    [selectedPropertyId, cancelReservationMutation, showToast]
  );

  const hasSearchOrFilter = searchQuery.trim().length > 0 || activeFilterCount > 0;
  const activeSections =
    loading && activeResidents.length === 0 ? [] : groupedRooms;

  const renderSectionItem = useCallback(
    ({
      item,
      index,
      section,
    }: {
      item: ResidentDirectoryItem;
      index: number;
      section: RoomGroup;
    }) => (
      <ResidentDirectoryRow
        resident={item}
        isFirst={index === 0}
        isLast={index === section.data.length - 1}
        onPress={openResidentProfile}
      />
    ),
    [openResidentProfile]
  );

  const listEmptyComponent = useMemo(() => {
    if (loading && activeResidents.length === 0) {
      return <LoadingState message="Loading residents..." style={styles.loadingWrap} />;
    }
    if (activeResidents.length === 0) {
      return (
        <EmptyState
          icon={Users}
          title="No residents yet"
          description="Add your first resident to manage rooms, monthly rent dues, and gate attendance."
          actionLabel="Add your first resident"
          onAction={() => router.push('/add-resident')}
          style={styles.emptyWrap}
        />
      );
    }
    return (
      <EmptyState
        icon={Search}
        title="No matching residents"
        description={
          hasSearchOrFilter
            ? 'Try adjusting your search query or clearing your active filters.'
            : 'No residents match the current view.'
        }
        actionLabel="Clear filters"
        onAction={clearAllFiltersAndSearch}
        style={styles.emptyWrap}
      />
    );
  }, [loading, activeResidents.length, hasSearchOrFilter, clearAllFiltersAndSearch]);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <OwnerHeader
        title="Residents"
        subtitle={selectedProperty?.name}
        showBack
        rightAction={
          <View style={styles.headerRightActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Join Requests"
              style={({ pressed }) => [
                styles.headerAddBtn,
                styles.joinReqBtn,
                pressed && styles.pressedFade,
              ]}
              onPress={() => router.push('/owner-join-requests')}>
              <UserCheck size={14} color={OwnerTheme.colors.textPrimary} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="PG Invite QR Code"
              style={({ pressed }) => [
                styles.headerAddBtn,
                styles.qrBtn,
                pressed && styles.pressedFade,
              ]}
              onPress={() => setInviteQrVisible(true)}>
              <QrCode size={14} color="#38BDF8" />
            </Pressable>
          </View>
        }
      />

      {!loadingProperties && !selectedPropertyId ? (
        <View style={styles.statePad}>
          <EmptyState
            icon={Users}
            title="No property selected"
            description="Create or select a PG property to view and manage your residents."
            actionLabel="Manage properties"
            onAction={() => router.push('/owner-properties')}
          />
        </View>
      ) : (
        <View style={styles.directoryBody}>
          <ResidentDirectoryToolbar
            quickCounts={quickCounts}
            totalBeds={selectedProperty?.total_beds}
            viewMode={viewMode}
            onChangeViewMode={setViewMode}
            searchQuery={searchQuery}
            onChangeSearchQuery={setSearchQuery}
            statusFilter={statusFilter}
            duesFilter={duesFilter}
            onSelectAllQuick={() => {
              triggerSelectionHaptic();
              setStatusFilter('all');
              setDuesFilter('all');
            }}
            onToggleUnpaidQuick={() => {
              triggerSelectionHaptic();
              setDuesFilter((prev) => (prev === 'pending' ? 'all' : 'pending'));
            }}
            onToggleOutsideQuick={() => {
              triggerSelectionHaptic();
              setStatusFilter((prev) => (prev === 'OUT' ? 'all' : 'OUT'));
            }}
            onToggleInsideQuick={() => {
              triggerSelectionHaptic();
              setStatusFilter((prev) => (prev === 'IN' ? 'all' : 'IN'));
            }}
            activeFilterCount={activeFilterCount}
            filteredCount={filteredResidents.length}
            onOpenFilterSheet={() => setFilterSheetVisible(true)}
            onClearFilters={clearFiltersOnly}
            errorMessage={errorMessage}
            onRetryError={() => {
              if (selectedPropertyId) void directoryQuery.refetch();
            }}
          />

          {viewMode === 'map' ? (
            <BedMapView
              rooms={rooms}
              residents={activeResidents}
              reservations={reservations}
              searchQuery={searchQuery}
              loading={mapLoading}
              refreshing={manualRefreshing}
              onRefresh={handleRefresh}
              onPressFreeBed={handlePressFreeBed}
              onPressOccupiedBed={openResidentProfile}
              onPressReservedBed={handlePressReservedBed}
              onPressAddResident={() => router.push('/add-resident')}
              onPressShareVacancy={handleShareVacancy}
            />
          ) : (
            <SectionList
              sections={activeSections}
              keyExtractor={(item) => item.id}
              renderSectionHeader={({ section }) => (
                <View style={styles.roomGroupHeader}>
                  <Text style={styles.roomGroupTitle}>Room {section.roomNumber}</Text>
                  <Text style={styles.roomGroupCount}>
                    {section.data.length}{' '}
                    {section.data.length === 1 ? 'resident' : 'residents'}
                  </Text>
                </View>
              )}
              renderItem={renderSectionItem}
              ListEmptyComponent={listEmptyComponent}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              stickySectionHeadersEnabled={false}
              initialNumToRender={15}
              maxToRenderPerBatch={15}
              windowSize={9}
              removeClippedSubviews={Platform.OS === 'android'}
              refreshControl={
                <RefreshControl
                  refreshing={manualRefreshing}
                  onRefresh={handleRefresh}
                  colors={[OwnerTheme.colors.primary]}
                />
              }
            />
          )}

          <FloatingActionPill
            label="Add Resident"
            icon={UserPlus}
            onPress={() => router.push('/add-resident')}
          />
        </View>
      )}

      <ResidentFilterSheet
        visible={filterSheetVisible}
        onClose={() => setFilterSheetVisible(false)}
        statusFilter={statusFilter}
        onChangeStatusFilter={setStatusFilter}
        duesFilter={duesFilter}
        onChangeDuesFilter={setDuesFilter}
        genderFilter={genderFilter}
        onChangeGenderFilter={setGenderFilter}
        effectiveRoomFilter={effectiveRoomFilter}
        availableRooms={availableRooms}
        onChangeRoomFilter={setRoomFilter}
        onClearAll={clearFiltersOnly}
        resultCount={filteredResidents.length}
      />

      <InviteQrModal
        visible={inviteQrVisible}
        propertyId={selectedPropertyId}
        propertyName={selectedProperty?.name || 'My PG'}
        onClose={() => setInviteQrVisible(false)}
      />

      <FreeBedActionModal
        visible={Boolean(freeBedTarget)}
        target={freeBedTarget}
        saving={createReservationMutation.isPending}
        onClose={() => setFreeBedTarget(null)}
        onAddResident={handleOpenAddResidentForBed}
        onReserveBed={handleReserveBed}
      />

      <ReservedBedDetailModal
        visible={Boolean(selectedReservation)}
        reservation={selectedReservation}
        cancelling={cancelReservationMutation.isPending}
        onClose={() => setSelectedReservation(null)}
        onConvertToResident={handleConvertReservation}
        onCancelReservation={handleCancelReservation}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: OwnerTheme.colors.background,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerAddBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: OwnerTheme.radius.full,
    backgroundColor: OwnerTheme.colors.primaryLight,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  joinReqBtn: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 9,
  },
  qrBtn: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 10,
  },
  pressedFade: {
    opacity: 0.78,
  },
  statePad: {
    flex: 1,
    padding: OwnerTheme.spacing.lg,
    justifyContent: 'center',
  },
  directoryBody: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: OwnerTheme.spacing.lg,
    paddingTop: 2,
    paddingBottom: OwnerTheme.spacing.xxxl,
  },
  loadingWrap: {
    marginTop: 28,
  },
  emptyWrap: {
    marginTop: 12,
  },
  roomGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginBottom: 6,
  },
  roomGroupTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: OwnerTheme.colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  roomGroupCount: {
    fontSize: 12,
    fontWeight: '500',
    color: OwnerTheme.colors.textMuted,
  },
});
