// Server-side Supabase auth for the studio owner: PKCE cookies + GitHub-only
// allowlist. The allowlist is enforced on every page (middleware) and every
// studio API request, independent of the Supabase session itself.

import { createServerClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { OwnerInfo } from '../lib/studio/types';
import { getSupabaseConfig, readEnv } from './env';
import { applyHeaderBag, HttpError } from './http';

export const DEFAULT_ALLOWED_GITHUB_LOGIN = 'Aayamz';

export interface GitHubIdentity {
  id: string;
  login: string;
  name: string;
  avatarUrl: string;
  email: string;
}

export interface AllowlistPolicy {
  allowedId?: string | null;
  allowedLogin?: string | null;
}

export interface AuthClient {
  supabase: SupabaseClient;
  apply(response: Response): Response;
}

export interface AuthOutcome {
  owner: OwnerInfo | null;
  hasUser: boolean;
  disallowed: boolean;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Pull the GitHub identity out of a Supabase user. Returns null for any non-GitHub login. */
export function extractGitHubIdentity(user: User): GitHubIdentity | null {
  const identities = Array.isArray(user.identities) ? user.identities : [];
  const identity = identities.find((item) => item.provider === 'github') ?? null;
  const provider = identity?.provider ?? asString(user.app_metadata?.provider);
  if (provider !== 'github') return null;

  const data = (identity?.identity_data ?? user.user_metadata ?? {}) as Record<string, unknown>;
  const login =
    asString(data.user_name) ??
    asString(data.preferred_username) ??
    asString(data.userName) ??
    asString(user.user_metadata?.user_name) ??
    asString(user.user_metadata?.preferred_username);
  const id =
    asString(data.sub) ??
    (identity && typeof identity.id === 'string' ? asString(identity.id) : null) ??
    (identity && typeof identity.id === 'number' ? String(identity.id) : null);
  if (!login || !id) return null;

  return {
    id,
    login,
    name: asString(data.full_name) ?? asString(data.name) ?? asString(user.user_metadata?.full_name) ?? login,
    avatarUrl: asString(data.avatar_url) ?? asString(user.user_metadata?.avatar_url) ?? '',
    email: asString(data.email) ?? asString(user.email) ?? '',
  };
}

export function allowlistPolicyFromEnv(): AllowlistPolicy {
  return {
    allowedId: readEnv('STUDIO_ALLOWED_GITHUB_ID') ?? null,
    allowedLogin: readEnv('STUDIO_ALLOWED_GITHUB_LOGIN') ?? DEFAULT_ALLOWED_GITHUB_LOGIN,
  };
}

/**
 * Single-owner gate. When a numeric GitHub ID is configured it is the sole
 * authority (usernames can be renamed); otherwise the GitHub login must match.
 */
export function isAllowedGitHubIdentity(identity: GitHubIdentity | null, policy: AllowlistPolicy): boolean {
  if (!identity) return false;
  const allowedId = policy.allowedId?.trim();
  if (allowedId) {
    return identity.id === allowedId || identity.id === `github|${allowedId}`;
  }
  const allowedLogin = (policy.allowedLogin?.trim() || DEFAULT_ALLOWED_GITHUB_LOGIN).toLowerCase();
  return identity.login.toLowerCase() === allowedLogin;
}

export function toOwnerInfo(identity: GitHubIdentity): OwnerInfo {
  return { login: identity.login, name: identity.name, avatar_url: identity.avatarUrl };
}

/**
 * Create a cookie-backed Supabase client for one request. Cookies set by the
 * library are collected and applied to whatever Response we finish with.
 */
export function createAuthClient(request: Request): AuthClient {
  const config = getSupabaseConfig();
  if (!config) {
    throw new HttpError(503, 'not_configured', 'Supabase environment variables are not configured yet.');
  }

  const pendingCookies: string[] = [];
  const pendingHeaders = new Map<string, string>();

  const supabase = createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll: () =>
        parseCookieHeader(request.headers.get('cookie') ?? '').map(({ name, value }) => ({ name, value })),
      setAll: (cookiesToSet, headersToSet) => {
        for (const { name, value, options } of cookiesToSet) {
          const serialized = serializeCookieHeader(name, value, options ?? {});
          const prefix = `${encodeURIComponent(name)}=`;
          const existing = pendingCookies.findIndex((cookie) => cookie.startsWith(prefix));
          if (existing >= 0) pendingCookies[existing] = serialized;
          else pendingCookies.push(serialized);
        }
        for (const [key, value] of Object.entries(headersToSet ?? {})) {
          pendingHeaders.set(key, value);
        }
      },
    },
  });

  const auth: AuthClient = {
    supabase,
    apply(response: Response): Response {
      return applyHeaderBag(response, pendingCookies, pendingHeaders);
    },
  };
  return auth;
}

/** Resolve the signed-in user and check the single-owner allowlist. */
export async function resolveOwner(auth: AuthClient, policy: AllowlistPolicy = allowlistPolicyFromEnv()): Promise<AuthOutcome> {
  const { data, error } = await auth.supabase.auth.getUser();
  if (error || !data.user) {
    return { owner: null, hasUser: false, disallowed: false };
  }
  const identity = extractGitHubIdentity(data.user);
  if (!isAllowedGitHubIdentity(identity, policy)) {
    // Not the owner: clear the local session cookies so the login page does not loop.
    try {
      await auth.supabase.auth.signOut({ scope: 'local' });
    } catch {
      // Clearing cookies is best-effort; the request is rejected either way.
    }
    return { owner: null, hasUser: true, disallowed: true };
  }
  return { owner: toOwnerInfo(identity as GitHubIdentity), hasUser: true, disallowed: false };
}

/** Resolve the owner or throw an HTTP error (for API handlers). */
export async function requireOwner(auth: AuthClient): Promise<OwnerInfo> {
  const outcome = await resolveOwner(auth);
  if (outcome.owner) return outcome.owner;
  if (outcome.disallowed) {
    throw new HttpError(403, 'forbidden', 'This GitHub account is not allowed to use this studio.');
  }
  throw new HttpError(401, 'unauthorized', 'Sign in with GitHub to use the studio.');
}
