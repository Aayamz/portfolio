// Service-role Supabase client. Only ever imported by server code. RLS is enabled
// with no anon/authenticated policies, so these routes are the only data path.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseConfig } from './env';
import { HttpError } from './http';

export function createAdminClient(): SupabaseClient {
  const config = getSupabaseConfig();
  if (!config) {
    throw new HttpError(503, 'not_configured', 'Supabase environment variables are not configured yet.');
  }
  return createClient(config.url, config.serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
