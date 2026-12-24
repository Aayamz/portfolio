# Studio Command Center Setup

The studio is an Astro app backed by a dedicated Supabase project, with GitHub
OAuth (through Supabase Auth) restricted to a single allowlisted owner. All
database access goes through server-side API routes using the service-role key;
RLS is enabled with no anon/authenticated policies.

## Prerequisites

1. **Supabase project** — create one at https://app.supabase.com/ (use a
   dedicated project for the studio).
2. **GitHub OAuth App** — used by Supabase Auth.
3. **VAPID keys** (optional, for Web Push notifications).

## 1. Create the tables

In the Supabase dashboard, open **SQL Editor** and run these files in order:

1. `supabase/migrations/20261224000000_studio_init.sql` — creates all studio
   tables, triggers, RLS enablement and privilege revocations.
2. `supabase/seed.sql` (optional) — loads the starter tasks, goals, prospects,
   money targets, agents and memory. Safe to re-run (idempotent).

`scripts/generate-studio-seed.mjs` is only the generator that produced
`supabase/seed.sql` from the old MindPalace data; you do not need to run it.

## 2. Configure GitHub sign-in

### GitHub OAuth App

GitHub → Settings → Developer settings → OAuth Apps → **New OAuth App**:

- **Application name:** Studio Command Center
- **Homepage URL:** `http://localhost:4321` (or your production URL)
- **Authorization callback URL:** `https://<project-ref>.supabase.co/auth/v1/callback`

Copy the **Client ID** and generate a **Client secret**.

### Supabase Auth

1. **Authentication → Providers → GitHub:** enable it and paste the Client ID
   and Client secret. Save.
2. **Authentication → URL Configuration:**
   - **Site URL:** `http://localhost:4321`
   - **Redirect URLs:** add
     - `http://localhost:4321/api/studio/auth/callback`
     - `https://aayamsoni.vercel.app/api/studio/auth/callback` (production)
3. Keep Email/other providers disabled if you only want GitHub sign-in. The app
   also rejects any non-GitHub identity.

## 3. Environment variables

Copy `.env.example` to `.env` in the project root and fill in the values from
**Project Settings → API**:

```env
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_ANON_KEY=<anon / publishable key>
SUPABASE_SERVICE_ROLE_KEY=<service_role / secret key>
```

Optional variables (see `.env.example` for the full list):

- `STUDIO_ALLOWED_GITHUB_LOGIN` (defaults to `Aayamz`) or
  `STUDIO_ALLOWED_GITHUB_ID` — single-owner allowlist. Prefer the numeric ID in
  production.
- `APP_ORIGIN` — public origin override, e.g. `https://aayamsoni.vercel.app`.
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` — Web Push. Generate
  with `npx web-push generate-vapid-keys --json`.
- `CRON_SECRET` — shared secret for `GET /api/cron/notify` (push sweep, run every
  15 minutes with `Authorization: Bearer <CRON_SECRET>`).

`.env` is gitignored. The service-role key bypasses RLS — keep it server-side
only and never give it a `PUBLIC_`/`NEXT_PUBLIC_` prefix.

## 4. Run locally

```bash
npx astro dev stop          # if a dev server is already running
npx astro dev --background  # starts on http://localhost:4321
```

- Public portfolio: http://localhost:4321/
- Studio: http://localhost:4321/studio (redirects to `/studio/login` until
  signed in with the allowlisted GitHub account)

If `/studio` still shows "Studio is not configured yet", the dev server was
started before `.env` existed — restart it.

## Production (Vercel)

1. Add the same env vars to the Vercel project (Production, optionally Preview).
   Set `APP_ORIGIN=https://aayamsoni.vercel.app`.
2. Add `https://aayamsoni.vercel.app/api/studio/auth/callback` to Supabase
   **Redirect URLs** and set the Supabase **Site URL** to the production URL.
3. Keep the GitHub OAuth App callback pointed at
   `https://<project-ref>.supabase.co/auth/v1/callback`.

## Authentication flow

`/api/studio/auth/login` starts Supabase GitHub OAuth (PKCE) with
`redirectTo=/api/studio/auth/callback`. The callback exchanges the code for a
session stored in same-site cookies; every `/studio` page and `/api/studio/*`
request then checks the GitHub login/ID against the allowlist.

## Notes

- The public portfolio at `/` is unaffected.
- `/studio` is private, excluded from the sitemap, and served with `noindex`.
- Agents authenticate to `/api/agent/*` with per-agent bearer tokens minted from
  Studio → Agents.
