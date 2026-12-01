/**
 * Residents Service Facade
 *
 * Re-exports types, room occupancy operations, directory/pagination queries,
 * and resident profile/lifecycle mutations from `src/services/residents/`.
 */
export type {
  BedSlot,
  ResidentChargeSummary,
  ResidentComplaintItem,
  ResidentDirectoryItem,
  ResidentMovementItem,
  ResidentProfileData,
  ResidentsPageParams,
  ResidentsPageResult,
  ResidentUpdatePatch,
  RoomDefinition,
  RoomWithOccupancy,
  UpdateResidentLockResult,
} from './residents/residents.types';

export {
  RESIDENTS_CACHE_PREFIX,
  writeLocalResidentMeta,
} from './residents/residents.types';

export {
  createRoom,
  fetchRoomsWithOccupancy,
  renameRoom,
} from './residents/rooms.service';

export {
  fetchResidentsDirectory,
  fetchResidentsPage,
  getCachedResidentsDirectory,
  subscribePropertyResidentsRealtime,
} from './residents/residents-directory.service';

export {
  checkoutResident,
  fetchResidentProfile,
  ownerCreateComplaint,
  ownerRecordMovement,
  updateResidentWithLock,
} from './residents/resident-lifecycle.service';
