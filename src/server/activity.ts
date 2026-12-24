// Append-only activity feed helper. Logging failures never break the action
// that triggered them; they are reported to the server log instead.

import type { SupabaseClient } from '@supabase/supabase-js';

export interface ActivityInput {
  actor: string;
  agent_id?: string | null;
  type: string;
  entity_type?: string;
  entity_id?: string;
  summary: string;
  payload?: Record<string, unknown>;
}

export async function logActivity(supabase: SupabaseClient, input: ActivityInput): Promise<void> {
  try {
    const { error } = await supabase.from('activity_events').insert({
      actor: input.actor,
      agent_id: input.agent_id ?? null,
      type: input.type,
      entity_type: input.entity_type ?? '',
      entity_id: input.entity_id ?? '',
      summary: input.summary.slice(0, 500),
      payload: input.payload ?? {},
    });
    if (error) console.error('[studio] activity log failed:', error.message);
  } catch (error) {
    console.error('[studio] activity log failed:', error instanceof Error ? error.message : error);
  }
}
