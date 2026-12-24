// Auth endpoints for the studio: GitHub OAuth via Supabase Auth (PKCE) and
// logout. These run before the owner gate; `handleStudioApi` applies the
// session cookies collected on the auth client to whatever Response is returned.

import { getAppOrigin } from '../env';
import { jsonResponse, redirectResponse } from '../http';
import { resolveOwner } from '../auth';
import type { RawStudioContext } from './context';

function loginUrl(origin: string, error?: string): string {
  const url = new URL('/studio/login', origin);
  if (error) url.searchParams.set('error', error);
  return url.toString();
}

/** GET /api/studio/auth/login — start GitHub OAuth and redirect to GitHub. */
export async function loginHandler(ctx: RawStudioContext): Promise<Response> {
  const origin = getAppOrigin(ctx.request);
  const { data, error } = await ctx.auth.supabase.auth.signInWithOAuth({
    provider: 'github',
    options: {
      redirectTo: `${origin}/api/studio/auth/callback`,
      scopes: 'read:user user:email',
    },
  });
  if (error || !data?.url) {
    console.error('[studio] OAuth start failed:', error?.message ?? 'no url returned');
    return redirectResponse(loginUrl(origin, 'oauth_start'));
  }
  return redirectResponse(data.url);
}

/** GET /api/studio/auth/callback — exchange the PKCE code, enforce allowlist, redirect. */
export async function callbackHandler(ctx: RawStudioContext): Promise<Response> {
  const origin = getAppOrigin(ctx.request);
  const url = ctx.url;

  if (url.searchParams.get('error')) {
    return redirectResponse(loginUrl(origin, 'oauth_denied'));
  }
  const code = url.searchParams.get('code');
  if (!code) {
    return redirectResponse(loginUrl(origin, 'oauth_missing_code'));
  }

  const { error } = await ctx.auth.supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error('[studio] OAuth code exchange failed:', error.message);
    return redirectResponse(loginUrl(origin, 'oauth_exchange'));
  }

  const outcome = await resolveOwner(ctx.auth);
  if (!outcome.owner) {
    return redirectResponse(loginUrl(origin, 'not_allowed'));
  }
  return redirectResponse(`${origin}/studio`, 303);
}

/** POST /api/studio/auth/logout — clear the local session cookies. */
export async function logoutHandler(ctx: RawStudioContext): Promise<Response> {
  const { error } = await ctx.auth.supabase.auth.signOut({ scope: 'local' });
  if (error) console.error('[studio] sign-out failed:', error.message);
  return jsonResponse({ ok: true });
}
