import { QUICK_JUMP_ROUTES } from '../dev-jump-routes';
import {
  DEV_PREVIEW_ROUTES,
  evaluateNavigationRedirect,
  OWNER_ROUTES,
  STUDENT_ROUTES,
  WARDEN_ROUTES,
} from '../navigation-guards';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

describe('navigation-guards', () => {
  describe('unauthenticated users', () => {
    it('redirects unauthenticated users to /login if they attempt to access protected routes', () => {
      expect(
        evaluateNavigationRedirect({
          hasSession: false,
          role: null,
          currentSegment: '(tabs)',
        })
      ).toBe('/login');

      expect(
        evaluateNavigationRedirect({
          hasSession: false,
          role: null,
          currentSegment: 'resident-dashboard',
        })
      ).toBe('/login');

      expect(
        evaluateNavigationRedirect({
          hasSession: false,
          role: null,
          currentSegment: 'receipt-detail',
        })
      ).toBe('/login');
    });

    it('does not redirect unauthenticated users if they are already on /login', () => {
      expect(
        evaluateNavigationRedirect({
          hasSession: false,
          role: null,
          currentSegment: 'login',
        })
      ).toBeNull();
    });
  });

  describe('owner persona', () => {
    it('redirects an authenticated owner away from /login to /owner-tabs', () => {
      expect(
        evaluateNavigationRedirect({
          hasSession: true,
          role: 'owner',
          currentSegment: 'login',
        })
      ).toBe('/owner-tabs');
    });

    it('redirects an authenticated owner away from student routes to /owner-tabs', () => {
      for (const studentRoute of STUDENT_ROUTES) {
        expect(
          evaluateNavigationRedirect({
            hasSession: true,
            role: 'owner',
            currentSegment: studentRoute,
          })
        ).toBe('/owner-tabs');
      }
    });

    it('permits an authenticated owner on owner routes (except raw /(tabs) which redirects to /owner-tabs) and shared routes', () => {
      for (const ownerRoute of OWNER_ROUTES) {
        expect(
          evaluateNavigationRedirect({
            hasSession: true,
            role: 'owner',
            currentSegment: ownerRoute,
          })
        ).toBe(ownerRoute === '(tabs)' ? '/owner-tabs' : null);
      }

      // Shared routes like receipt-detail
      expect(
        evaluateNavigationRedirect({
          hasSession: true,
          role: 'owner',
          currentSegment: 'receipt-detail',
        })
      ).toBeNull();
    });
  });

  describe('student persona', () => {
    it('redirects an authenticated student away from /login to /resident-tabs', () => {
      expect(
        evaluateNavigationRedirect({
          hasSession: true,
          role: 'student',
          currentSegment: 'login',
        })
      ).toBe('/resident-tabs');
    });

    it('redirects an authenticated student away from owner routes to /resident-tabs', () => {
      for (const ownerRoute of OWNER_ROUTES) {
        expect(
          evaluateNavigationRedirect({
            hasSession: true,
            role: 'student',
            currentSegment: ownerRoute,
          })
        ).toBe('/resident-tabs');
      }
    });

    it('permits an authenticated student on student routes (except raw student-dashboard which redirects to /resident-tabs) and shared routes', () => {
      for (const studentRoute of STUDENT_ROUTES) {
        expect(
          evaluateNavigationRedirect({
            hasSession: true,
            role: 'student',
            currentSegment: studentRoute,
          })
        ).toBe(studentRoute === 'resident-dashboard' ? '/resident-tabs' : null);
      }

      // Shared routes like receipt-detail
      expect(
        evaluateNavigationRedirect({
          hasSession: true,
          role: 'student',
          currentSegment: 'receipt-detail',
        })
      ).toBeNull();
    });
  });

  describe('warden role', () => {
    it('keeps wardens on warden routes and sends them away from everything else', () => {
      for (const route of WARDEN_ROUTES) {
        expect(
          evaluateNavigationRedirect({ hasSession: true, role: 'warden', currentSegment: route })
        ).toBeNull();
      }
      for (const route of [...OWNER_ROUTES, ...STUDENT_ROUTES.filter((r) => r !== 'resident-profile-edit'), 'login']) {
        expect(
          evaluateNavigationRedirect({ hasSession: true, role: 'warden', currentSegment: route })
        ).toBe('/warden-dashboard');
      }
    });

    it('blocks owners and students from the warden dashboard and warden settings', () => {
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'owner', currentSegment: 'warden-dashboard' })
      ).toBe('/owner-tabs');
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'owner', currentSegment: 'warden-settings' })
      ).toBe('/owner-tabs');
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'student', currentSegment: 'warden-dashboard' })
      ).toBe('/resident-tabs');
    });

    it('lets owners reach warden management and retires student-food-updates in favor of student-announcements and student-menu', () => {
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'owner', currentSegment: 'owner-wardens' })
      ).toBeNull();
      expect((STUDENT_ROUTES as readonly string[]).includes('student-food-updates')).toBe(false);
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'student', currentSegment: 'resident-menu' })
      ).toBeNull();
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'owner', currentSegment: 'residents-directory' })
      ).toBeNull();
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'owner', currentSegment: 'resident-profile' })
      ).toBeNull();
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'student', currentSegment: 'residents-directory' })
      ).toBe('/resident-tabs');
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'warden', currentSegment: 'resident-profile' })
      ).toBe('/warden-dashboard');
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'student', currentSegment: 'owner-wardens' })
      ).toBe('/resident-tabs');
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'owner', currentSegment: 'owner-announcements' })
      ).toBeNull();
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'owner', currentSegment: 'notification-center' })
      ).toBeNull();
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'student', currentSegment: 'owner-announcements' })
      ).toBe('/resident-tabs');
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'warden', currentSegment: 'notification-center' })
      ).toBe('/warden-dashboard');
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'student', currentSegment: 'resident-announcements' })
      ).toBeNull();
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'student', currentSegment: 'resident-notifications' })
      ).toBeNull();
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'owner', currentSegment: 'resident-announcements' })
      ).toBe('/owner-tabs');
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'warden', currentSegment: 'resident-notifications' })
      ).toBe('/warden-dashboard');

      // QR self-onboarding routes
      expect(
        evaluateNavigationRedirect({ hasSession: false, role: null, currentSegment: 'join-pg' })
      ).toBeNull();
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'student', currentSegment: 'pending-approval' })
      ).toBeNull();
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'owner', currentSegment: 'owner-join-requests' })
      ).toBeNull();
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'student', currentSegment: 'owner-join-requests' })
      ).toBe('/resident-tabs');
    });

    it('enforces strict allowlist for dev/admin routes and unknown segments', () => {
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'student', currentSegment: 'admin-owners' })
      ).toBe('/resident-tabs');
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'student', currentSegment: 'dev-monitor' })
      ).toBe('/resident-tabs');
      expect(
        evaluateNavigationRedirect({ hasSession: true, role: 'student', currentSegment: 'unknown-route' })
      ).toBe('/resident-tabs');
      expect(
        evaluateNavigationRedirect({
          hasSession: true,
          role: 'owner',
          currentSegment: 'admin-owners',
          userEmail: 'regular.owner@example.com',
          isDevBuild: false,
        })
      ).toBe('/owner-tabs');
      expect(
        evaluateNavigationRedirect({
          hasSession: true,
          role: 'owner',
          currentSegment: 'admin-owners',
          userEmail: 'admin.pgwala@gmail.com',
          isDevBuild: false,
        })
      ).toBeNull();
      expect(
        evaluateNavigationRedirect({
          hasSession: true,
          role: 'owner',
          currentSegment: 'unknown-route',
        })
      ).toBe('/owner-tabs');
    });

    it('permits cross-role read-only preview ONLY for allowlisted owners with devPreviewActive', () => {
      // Allowlisted admin owner with devPreviewActive=true can open all resident, warden, and join-pg routes
      for (const route of DEV_PREVIEW_ROUTES) {
        expect(
          evaluateNavigationRedirect({
            hasSession: true,
            role: 'owner',
            currentSegment: route,
            userEmail: 'admin.pgwala@gmail.com',
            isDevBuild: false,
            devPreviewActive: true,
          })
        ).toBeNull();
      }

      // Even with devPreviewActive=true, admin owner is still blocked from /login and unknown segments
      expect(
        evaluateNavigationRedirect({
          hasSession: true,
          role: 'owner',
          currentSegment: 'login',
          userEmail: 'admin.pgwala@gmail.com',
          isDevBuild: false,
          devPreviewActive: true,
        })
      ).toBe('/owner-tabs');
      expect(
        evaluateNavigationRedirect({
          hasSession: true,
          role: 'owner',
          currentSegment: 'unknown-route',
          userEmail: 'admin.pgwala@gmail.com',
          isDevBuild: false,
          devPreviewActive: true,
        })
      ).toBe('/owner-tabs');

      // Allowlisted admin owner WITHOUT devPreviewActive stays locked to owner routes
      expect(
        evaluateNavigationRedirect({
          hasSession: true,
          role: 'owner',
          currentSegment: 'resident-tabs',
          userEmail: 'admin.pgwala@gmail.com',
          isDevBuild: false,
          devPreviewActive: false,
        })
      ).toBe('/owner-tabs');

      // Regular non-allowlisted owner CANNOT bypass via devPreviewActive=true in production
      for (const route of DEV_PREVIEW_ROUTES) {
        expect(
          evaluateNavigationRedirect({
            hasSession: true,
            role: 'owner',
            currentSegment: route,
            userEmail: 'regular.owner@example.com',
            isDevBuild: false,
            devPreviewActive: true,
          })
        ).toBe('/owner-tabs');
      }

      // Students and wardens can NEVER escalate via devPreviewActive=true even with an admin email
      expect(
        evaluateNavigationRedirect({
          hasSession: true,
          role: 'student',
          currentSegment: 'owner-tabs',
          userEmail: 'admin.pgwala@gmail.com',
          isDevBuild: true,
          devPreviewActive: true,
        })
      ).toBe('/resident-tabs');
      expect(
        evaluateNavigationRedirect({
          hasSession: true,
          role: 'warden',
          currentSegment: 'owner-tabs',
          userEmail: 'admin.pgwala@gmail.com',
          isDevBuild: true,
          devPreviewActive: true,
        })
      ).toBe('/warden-dashboard');
    });

    it('lists every resident, warden, and owner route in Developer Monitor Quick Jump', () => {
      const jumpIds = new Set(QUICK_JUMP_ROUTES.map((r) => r.id));

      for (const studentRoute of STUDENT_ROUTES) {
        expect(jumpIds.has(studentRoute)).toBe(true);
        const entry = QUICK_JUMP_ROUTES.find((r) => r.id === studentRoute);
        expect(entry?.previewPersona).toBe('resident');
      }

      expect(jumpIds.has('join-pg')).toBe(true);
      expect(
        QUICK_JUMP_ROUTES.find((r) => r.id === 'join-pg')?.previewPersona
      ).toBe('resident');

      for (const wardenRoute of WARDEN_ROUTES.filter(
        (r) => r !== 'resident-profile-edit'
      )) {
        expect(jumpIds.has(wardenRoute)).toBe(true);
        const entry = QUICK_JUMP_ROUTES.find((r) => r.id === wardenRoute);
        expect(entry?.previewPersona).toBe('warden');
      }

      for (const ownerRoute of OWNER_ROUTES.filter((r) => r !== '(tabs)')) {
        expect(jumpIds.has(ownerRoute)).toBe(true);
      }
    });
  });
});