import type { Href } from 'expo-router';

export type JumpRoleFilter = 'ALL' | 'OWNER' | 'RESIDENT' | 'WARDEN' | 'ADMIN';
export type DevPreviewPersona = 'resident' | 'warden';

export interface QuickJumpRouteItem {
  id: string;
  label: string;
  path: Href;
  subtitle: string;
  role: Exclude<JumpRoleFilter, 'ALL'>;
  previewPersona?: DevPreviewPersona;
  requiresResidentId?: boolean;
}

export const QUICK_JUMP_ROUTES: readonly QuickJumpRouteItem[] = [
  // Admin
  {
    id: 'admin-owners',
    label: 'Create PG Owner',
    path: '/admin-owners',
    subtitle: 'Provision new PG owner login & first PG',
    role: 'ADMIN',
  },

  // Owner
  {
    id: 'owner-tabs',
    label: 'Owner Home (Tabs)',
    path: '/owner-tabs',
    subtitle: 'Hero dashboard & 5-tab owner shell',
    role: 'OWNER',
  },
  {
    id: 'billing-management',
    label: 'Billing Management',
    path: '/billing-management',
    subtitle: 'Rent, electricity, expenses & receipts',
    role: 'OWNER',
  },
  {
    id: 'resident-in-out',
    label: 'Gate Attendance (In/Out)',
    path: '/resident-in-out',
    subtitle: 'Inside/Outside, late alerts & leave',
    role: 'OWNER',
  },
  {
    id: 'food-menu',
    label: 'Food Menu Editor',
    path: '/food-menu',
    subtitle: 'Daily meals, timings & publish controls',
    role: 'OWNER',
  },
  {
    id: 'owner-complaints',
    label: 'Maintenance & Complaints',
    path: '/owner-complaints',
    subtitle: 'Resident issues & resolution workflow',
    role: 'OWNER',
  },
  {
    id: 'residents-directory',
    label: 'Residents Directory',
    path: '/residents-directory',
    subtitle: 'All rooms, beds, reservations & dues',
    role: 'OWNER',
  },
  {
    id: 'owner-join-requests',
    label: 'Join Requests',
    path: '/owner-join-requests',
    subtitle: 'Approve or reject QR self-signups',
    role: 'OWNER',
  },
  {
    id: 'add-resident',
    label: 'Add Resident',
    path: '/add-resident',
    subtitle: 'New resident onboarding & bed allocation',
    role: 'OWNER',
  },
  {
    id: 'resident-profile',
    label: 'Resident Profile (Owner View)',
    path: '/resident-profile',
    subtitle: 'Uses selected preview resident',
    role: 'OWNER',
    requiresResidentId: true,
  },
  {
    id: 'edit-resident',
    label: 'Edit Resident',
    path: '/edit-resident',
    subtitle: 'Uses selected preview resident',
    role: 'OWNER',
    requiresResidentId: true,
  },
  {
    id: 'owner-announcements',
    label: 'Owner Announcements',
    path: '/owner-announcements',
    subtitle: 'Broadcast push & WhatsApp notices',
    role: 'OWNER',
  },
  {
    id: 'notification-center',
    label: 'Notifications Center',
    path: '/notification-center',
    subtitle: 'Combined complaints & gate alerts feed',
    role: 'OWNER',
  },
  {
    id: 'owner-properties',
    label: 'Manage Properties',
    path: '/owner-properties',
    subtitle: 'PG details, UPI, Wi-Fi, curfew & invite code',
    role: 'OWNER',
  },
  {
    id: 'owner-wardens',
    label: 'Manage Wardens',
    path: '/owner-wardens',
    subtitle: 'Assign & manage PG wardens',
    role: 'OWNER',
  },
  {
    id: 'owner-settings',
    label: 'Owner Settings',
    path: '/owner-settings',
    subtitle: 'Account, properties, wardens & tools',
    role: 'OWNER',
  },
  {
    id: 'owner-notifications',
    label: 'Owner Notification Settings',
    path: '/owner-notifications',
    subtitle: 'Alert preferences & quiet hours',
    role: 'OWNER',
  },
  {
    id: 'owner-profile-edit',
    label: 'Owner Profile Edit',
    path: '/owner-profile-edit',
    subtitle: 'Update owner name, phone & password',
    role: 'OWNER',
  },

  // Resident (all STUDENT_ROUTES + join-pg)
  {
    id: 'resident-tabs',
    label: 'Resident App (All 5 Tabs)',
    path: '/resident-tabs',
    subtitle: 'Full swipeable resident experience',
    role: 'RESIDENT',
    previewPersona: 'resident',
  },
  {
    id: 'resident-dashboard',
    label: 'Resident Dashboard',
    path: '/resident-dashboard',
    subtitle: 'Home status, dues, menu & washing machine',
    role: 'RESIDENT',
    previewPersona: 'resident',
  },
  {
    id: 'resident-billing',
    label: 'Resident Billing & Receipts',
    path: '/resident-billing',
    subtitle: 'Rent/EB bills, UPI pay & payment proofs',
    role: 'RESIDENT',
    previewPersona: 'resident',
  },
  {
    id: 'resident-complaints',
    label: 'Resident Complaints',
    path: '/resident-complaints',
    subtitle: 'Raise & track maintenance issues',
    role: 'RESIDENT',
    previewPersona: 'resident',
  },
  {
    id: 'resident-gate-history',
    label: 'Resident Gate History',
    path: '/resident-gate-history',
    subtitle: 'In/Out timeline & multi-day leave status',
    role: 'RESIDENT',
    previewPersona: 'resident',
  },
  {
    id: 'resident-menu',
    label: 'Resident Food Menu',
    path: '/resident-menu',
    subtitle: 'Daily menu schedule & meal opt-in',
    role: 'RESIDENT',
    previewPersona: 'resident',
  },
  {
    id: 'resident-chat',
    label: 'Resident PG Chat',
    path: '/resident-chat',
    subtitle: 'Property group chat messages',
    role: 'RESIDENT',
    previewPersona: 'resident',
  },
  {
    id: 'resident-accommodation',
    label: 'Resident Room & Wi-Fi Info',
    path: '/resident-accommodation',
    subtitle: 'Room, bed, Wi-Fi, curfew & contacts',
    role: 'RESIDENT',
    previewPersona: 'resident',
  },
  {
    id: 'resident-announcements',
    label: 'Resident Notices & Food Alerts',
    path: '/resident-announcements',
    subtitle: 'PG notices & kitchen ready alerts',
    role: 'RESIDENT',
    previewPersona: 'resident',
  },
  {
    id: 'resident-notifications',
    label: 'Resident Notification Settings',
    path: '/resident-notifications',
    subtitle: 'Push toggles & meal notification controls',
    role: 'RESIDENT',
    previewPersona: 'resident',
  },
  {
    id: 'resident-settings',
    label: 'Resident Settings',
    path: '/resident-settings',
    subtitle: 'Profile hero, accommodation & compliance',
    role: 'RESIDENT',
    previewPersona: 'resident',
  },
  {
    id: 'resident-profile-edit',
    label: 'Resident Profile Edit',
    path: '/resident-profile-edit',
    subtitle: 'Phone number & password update form',
    role: 'RESIDENT',
    previewPersona: 'resident',
  },
  {
    id: 'pending-approval',
    label: 'Pending Approval Screen',
    path: '/pending-approval',
    subtitle: 'Post-signup waiting room for owner review',
    role: 'RESIDENT',
    previewPersona: 'resident',
  },
  {
    id: 'join-pg',
    label: 'Join PG (Invite Signup)',
    path: '/join-pg',
    subtitle: 'QR / invite-code resident registration flow',
    role: 'RESIDENT',
    previewPersona: 'resident',
  },

  // Warden
  {
    id: 'warden-dashboard',
    label: 'Warden Dashboard',
    path: '/warden-dashboard',
    subtitle: '1-tap food ready & delay broadcast screen',
    role: 'WARDEN',
    previewPersona: 'warden',
  },
  {
    id: 'warden-settings',
    label: 'Warden Settings',
    path: '/warden-settings',
    subtitle: 'Assigned PG, call owner & compliance',
    role: 'WARDEN',
    previewPersona: 'warden',
  },
];
