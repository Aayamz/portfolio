// Periodic push sweep: daily brief (from 08:00 IST), due tasks (30 min before
// start), overdue digest (from 09:00 IST), pending approvals / new submissions
// not yet announced, and goal / money deadlines 7 days and 1 day out.
//
// Trigger every 15 minutes from an external cron (cron-job.org, GitHub Actions)
// or Vercel Cron:
//   GET /api/cron/notify  with  Authorization: Bearer <CRON_SECRET>
//   or  ?secret=<CRON_SECRET>
// Each notification is claimed in notification_log first, so repeated runs
// never double-send.

import type { APIRoute } from 'astro';
import { getCronSecret, isSupabaseConfigured } from '../../../server/env';
import { errorResponse, jsonResponse, toErrorResponse } from '../../../server/http';
import { runNotificationSweep } from '../../../server/notifications';
import { createAdminClient } from '../../../server/supabase';
import { safeEqualText } from '../../../server/studio/tokens';

export const prerender = false;

function readCronSecret(request: Request, url: URL): string | null {
  const auth = request.headers.get('authorization');
  if (auth) {
    const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (match) return match[1].trim();
  }
  const header = request.headers.get('x-cron-secret');
  if (header) return header.trim();
  return url.searchParams.get('secret');
}

async function handleCron(request: Request): Promise<Response> {
  const configuredSecret = getCronSecret();
  if (!configuredSecret) {
    return errorResponse(503, 'cron_not_configured', 'CRON_SECRET is not configured on the server.');
  }
  if (!isSupabaseConfigured()) {
    return errorResponse(503, 'not_configured', 'Supabase environment variables are not configured yet.');
  }

  const provided = readCronSecret(request, new URL(request.url));
  if (!provided || !safeEqualText(provided, configuredSecret)) {
    return errorResponse(401, 'unauthorized', 'Invalid cron secret.');
  }

  try {
    const admin = createAdminClient();
    const result = await runNotificationSweep(admin, new Date());
    return jsonResponse({ ok: true, ...result });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export const GET: APIRoute = ({ request }) => handleCron(request);
export const POST: APIRoute = ({ request }) => handleCron(request);
