// /api/studio/* — owner-only JSON API (cookie session from Supabase Auth).
// Auth endpoints are public; everything else resolves the allowlisted GitHub
// owner before touching the database. One catch-all Astro route calls this.

import type { OwnerInfo } from '../../lib/studio/types';
import { createAuthClient, resolveOwner } from '../auth';
import { isSupabaseConfigured } from '../env';
import { errorResponse, HttpError, jsonResponse, toErrorResponse } from '../http';
import { mapActivity } from '../mappers';
import { Router, splitSubPath, type RouteHandler, type RouteMatchContext } from '../router';
import { createAdminClient } from '../supabase';
import { callbackHandler, loginHandler, logoutHandler } from './auth-routes';
import { buildBootstrap } from './bootstrap';
import {
  assertOk,
  type RawStudioContext,
  type StudioContext,
  type StudioHandler,
} from './context';
import { registerAgentRoutes } from './agents';
import { registerApprovalRoutes } from './approvals';
import { registerGoalRoutes } from './goals';
import { registerMemoryRoutes } from './memory';
import { registerMoneyRoutes } from './money';
import { registerPlanRoutes } from './plans';
import { registerProspectRoutes } from './prospects';
import { registerPushRoutes } from './push-routes';
import { registerSubmissionRoutes } from './submissions';
import { registerTaskRoutes } from './tasks';

async function bootstrapHandler(ctx: StudioContext) {
  const payload = await buildBootstrap(ctx.admin, ctx.owner);
  return jsonResponse(payload);
}

async function activityHandler(ctx: StudioContext) {
  const limitParam = Number(ctx.url.searchParams.get('limit') ?? 80);
  const limit = Number.isFinite(limitParam) ? Math.min(200, Math.max(1, Math.trunc(limitParam))) : 80;
  const { data, error } = await ctx.admin
    .from('activity_events')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  assertOk({ error }, 'list activity');
  return jsonResponse(((data ?? []) as unknown[]).map(mapActivity));
}

function methodNotAllowed(allowed: string[]): Response {
  const response = errorResponse(405, 'method_not_allowed', 'Method not allowed for this endpoint.');
  response.headers.set('allow', [...allowed, 'OPTIONS'].join(', '));
  return response;
}

export async function handleStudioApi(request: Request): Promise<Response> {
  if (!isSupabaseConfigured()) {
    return errorResponse(503, 'not_configured', 'Supabase environment variables are not configured yet.');
  }

  const auth = createAuthClient(request);
  const admin = createAdminClient();
  const url = new URL(request.url);
  const sub = `/${splitSubPath(url.pathname, '/api/studio')}`;

  let cachedOwner: OwnerInfo | undefined;
  const protect =
    (handler: StudioHandler): RouteHandler =>
    async (rctx: RouteMatchContext) => {
      if (!cachedOwner) {
        const outcome = await resolveOwner(auth);
        if (outcome.disallowed) {
          throw new HttpError(403, 'forbidden', 'This GitHub account is not allowed to use this studio.');
        }
        if (!outcome.owner) {
          throw new HttpError(401, 'unauthorized', 'Sign in with GitHub to use the studio.');
        }
        cachedOwner = outcome.owner;
      }
      return handler({ ...rctx, admin, auth, owner: cachedOwner });
    };

  const router = new Router();
  const raw =
    (handler: (ctx: RawStudioContext) => Promise<Response> | Response): RouteHandler =>
    (rctx) =>
      handler({ ...rctx, admin, auth });

  // Public auth endpoints
  router.get('/auth/login', raw(loginHandler));
  router.get('/auth/callback', raw(callbackHandler));
  router.post('/auth/logout', raw(logoutHandler));

  // Owner endpoints
  router.get('/bootstrap', protect(bootstrapHandler));
  router.get('/activity', protect(activityHandler));
  registerTaskRoutes(router, protect);
  registerPlanRoutes(router, protect);
  registerGoalRoutes(router, protect);
  registerMoneyRoutes(router, protect);
  registerProspectRoutes(router, protect);
  registerApprovalRoutes(router, protect);
  registerSubmissionRoutes(router, protect);
  registerMemoryRoutes(router, protect);
  registerAgentRoutes(router, protect);
  registerPushRoutes(router, protect);

  let response: Response;
  try {
    const match = router.match(request.method, sub);
    if (match.kind === 'found') {
      response = await match.handler({ request, url, params: match.params });
    } else if (match.kind === 'method_not_allowed') {
      response = methodNotAllowed(match.allowed);
    } else {
      response = errorResponse(404, 'not_found', 'Unknown studio endpoint.');
    }
  } catch (error) {
    response = toErrorResponse(error);
  }
  return auth.apply(response);
}
