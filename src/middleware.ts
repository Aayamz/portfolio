// Guards /studio pages: only the allowlisted GitHub owner gets through.
// API routes authenticate themselves (defense in depth); this middleware only
// handles page navigation and cookie refresh.

import { defineMiddleware } from 'astro:middleware';
import type { OwnerInfo } from './lib/studio/types';
import { createAuthClient, resolveOwner } from './server/auth';
import { isSupabaseConfigured } from './server/env';

const STUDIO_STATIC_PREFIXES = ['/studio/icons/', '/studio/sw.js', '/studio/manifest.webmanifest'];

function studioPath(pathname: string): boolean {
  if (!(pathname === '/studio' || pathname.startsWith('/studio/'))) return false;
  if (STUDIO_STATIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix))) return false;
  // Any other static file (e.g. /studio/robots.txt) is not a gated page.
  if (/\.[a-z0-9]{1,8}$/i.test(pathname)) return false;
  return true;
}

function withNoIndex(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  headers.set('Cache-Control', 'private, no-store, max-age=0');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;
  if (!studioPath(pathname)) return next();

  // Before Supabase is configured, pages render a setup checklist instead of redirecting.
  if (!isSupabaseConfigured()) {
    return withNoIndex(await next());
  }

  const auth = createAuthClient(context.request);
  try {
    const outcome = await resolveOwner(auth);

    if (pathname === '/studio/login') {
      if (outcome.owner) {
        return auth.apply(Response.redirect(new URL('/studio', context.url), 302));
      }
      return auth.apply(withNoIndex(await next()));
    }

    if (!outcome.owner) {
      const target = new URL('/studio/login', context.url);
      if (outcome.disallowed) target.searchParams.set('error', 'not_allowed');
      return auth.apply(Response.redirect(target, 302));
    }

    context.locals.owner = outcome.owner satisfies OwnerInfo;
    return auth.apply(withNoIndex(await next()));
  } catch (error) {
    console.error('[studio] auth middleware failed:', error instanceof Error ? error.message : error);
    return new Response('Studio is temporarily unavailable. Try again in a minute.', {
      status: 503,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'retry-after': '30',
        'cache-control': 'private, no-store, max-age=0',
        'x-robots-tag': 'noindex, nofollow',
      },
    });
  }
});
