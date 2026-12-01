/**
 * Role-Based Route Guard & Navigation Evaluation
 *
 * Security model: STRICT EXPLICIT ALLOWLIST per role.
 * Any route not explicitly permitted for the active role is redirected to that role's home.
 */

import { isDeveloperAccessAllowed } from './dev-tasks';

export const STUDENT_ROUTES = [
  'resident-tabs',
  'resident-dashboard',
  'resident-billing',
  'resident-complaints',
  'resident-chat',
  'resident-gate-history',
  'resident-menu',
  'resident-settings',
  'resident-profile-edit',
  'resident-accommodation',
  'resident-announcements',
  'resident-notifications',
  'pending-approval',
] as const;

export const OWNER_ROUTES = [
  '(tabs)',
  'owner-tabs',
  'resident-in-out',
  'add-resident',
  'edit-resident',
  'residents-directory',
  'resident-profile',
  'owner-join-requests',
  'food-menu',
  'billing-management',
  'owner-complaints',
  'owner-settings',
  'owner-profile-edit',
  'owner-properties',
  'owner-notifications',
  'owner-wardens',
  'owner-announcements',
  'notification-center',
] as const;

export const WARDEN_ROUTES = [
  'warden-dashboard',
  'warden-settings',
  'resident-profile-edit',
] as const;

export const SHARED_AUTH_ROUTES = ['receipt-detail'] as const;

export const DEV_ROUTES = ['admin-owners', 'dev-monitor'] as const;

export interface NavigationGuardState {
  hasSession: boolean;
  role: 'owner' | 'student' | 'warden' | null | undefined;
  currentSegment: string | undefined;
  userEmail?: string | null;
  isDevBuild?: boolean;
}

/**
 * Evaluates target route redirect based on authentication state, user role, and active segment.
 * Returns the path to redirect to, or null if caller is permitted on current segment.
 */
export function evaluateNavigationRedirect(state: NavigationGuardState): string | null {
  const { hasSession, role, currentSegment, userEmail, isDevBuild } = state;
  const inAuthGroup = currentSegment === 'login' || currentSegment === 'join-pg';

  // 1. Unauthenticated / missing profile
  if (!hasSession || !role) {
    return inAuthGroup ? null : '/login';
  }

  // 2. Owner Persona: strict allowlist (+ developer routes if email allowlisted)
  if (role === 'owner') {
    if (!currentSegment || inAuthGroup || currentSegment === '(tabs)') {
      return '/owner-tabs';
    }
    if (
      (OWNER_ROUTES as readonly string[]).includes(currentSegment) ||
      (SHARED_AUTH_ROUTES as readonly string[]).includes(currentSegment)
    ) {
      return null;
    }
    if (
      (DEV_ROUTES as readonly string[]).includes(currentSegment) &&
      isDeveloperAccessAllowed(userEmail, { isDevBuild })
    ) {
      return null;
    }
    return '/owner-tabs';
  }

  // 3. Student Persona: strict allowlist only
  if (role === 'student') {
    if (!currentSegment || inAuthGroup || currentSegment === 'resident-dashboard') {
      return '/resident-tabs';
    }
    if (
      (STUDENT_ROUTES as readonly string[]).includes(currentSegment) ||
      (SHARED_AUTH_ROUTES as readonly string[]).includes(currentSegment)
    ) {
      return null;
    }
    return '/resident-tabs';
  }

  // 4. Warden Persona: only warden routes (plus shared profile edit)
  if (role === 'warden') {
    if (currentSegment && (WARDEN_ROUTES as readonly string[]).includes(currentSegment)) {
      return null;
    }
    return '/warden-dashboard';
  }

  // 5. Unknown / invalid role
  return inAuthGroup ? null : '/login';
}

