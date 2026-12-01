# PGwala Staging, RLS & Release Checklist

This guide documents how to keep **Preview (Staging)** and **Production** strictly isolated and verify database security before every pilot or production release.

---

## 1. Staging Supabase Project Setup
1. Create a second Supabase project (e.g. `pgwala-staging`).
2. Push all local migrations to staging first:
   ```bash
   npx supabase link --project-ref <STAGING_PROJECT_REF>
   npx supabase db push
   ```
3. Deploy all Edge Functions to staging (uses root `supabase/config.toml` so `cleanup-old-storage` and `resident-join-request` preserve `verify_jwt = false`):
   ```bash
   npx supabase functions deploy
   ```
4. Configure EAS Environment Variables for the **`preview`** environment (never reuse production Supabase keys in `preview`):
   ```bash
   npx eas-cli@latest env:create --environment preview --name EXPO_PUBLIC_SUPABASE_URL --value "<STAGING_URL>"
   npx eas-cli@latest env:create --environment preview --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value "<STAGING_PUBLISHABLE_KEY>"
   npx eas-cli@latest env:create --environment preview --name EXPO_PUBLIC_POSTHOG_API_KEY --value "<POSTHOG_KEY>"
   ```

---

## 2. Sentry Source Maps (Enabled in `eas.json`)
`SENTRY_DISABLE_AUTO_UPLOAD` has been removed from `eas.json` so release builds upload readable TypeScript source maps to Sentry.
Configure your Sentry auth token once in EAS Secrets for both `preview` and `production`:
```bash
npx eas-cli@latest env:create --environment preview --name SENTRY_AUTH_TOKEN --value "<YOUR_SENTRY_AUTH_TOKEN>" --visibility secret
npx eas-cli@latest env:create --environment production --name SENTRY_AUTH_TOKEN --value "<YOUR_SENTRY_AUTH_TOKEN>" --visibility secret
```

---

## 3. Live Multi-Tenant RLS Verification
1. Copy `.env.test.example` to `.env.test` (gitignored) and populate 5 **non-production** staging accounts (`owner`, `other_owner`, `warden`, `resident`, `other_resident`) plus `SUPABASE_TEST_URL` and `SUPABASE_TEST_PUBLISHABLE_KEY`.
2. Run strict RLS verification against staging before every release:
   ```bash
   npm run test:rls -- --strict
   ```
3. Verify `0` failed assertions across anonymous isolation, cross-owner isolation, cross-resident isolation, write protection, and warden property isolation.

---

## 4. Pre-Release Gate
Before cutting a `production` build or OTA update:
1. `npx tsc --noEmit` — 0 errors
2. `npx expo lint` — 0 errors
3. `npm test -- --watchAll=false` — all Jest & PGlite RLS tests passing
4. `npx expo-doctor` — 20/20 checks passing
5. `npm run test:rls -- --strict` — passing against staging
6. Push migrations & Edge Functions to production only after staging passes.
