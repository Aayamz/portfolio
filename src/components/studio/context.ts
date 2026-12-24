// Shared React context for the studio app. Every tab reads `data` and calls
// `mutate` (which refreshes the bootstrap snapshot after a successful write).

import { createContext, useContext } from 'react';
import type { Bootstrap } from '../../lib/studio/types';

export type ToastKind = 'info' | 'success' | 'error';

export type StudioTab =
  | 'overview'
  | 'tasks'
  | 'plans'
  | 'goals'
  | 'money'
  | 'prospects'
  | 'approvals'
  | 'inbox'
  | 'agents'
  | 'memory'
  | 'activity';

export const STUDIO_TABS: readonly StudioTab[] = [
  'overview',
  'tasks',
  'plans',
  'goals',
  'money',
  'prospects',
  'approvals',
  'inbox',
  'agents',
  'memory',
  'activity',
];

/** Map a /studio URL pathname to a tab. Unknown studio paths fall back to overview. */
export function tabFromPath(pathname: string): StudioTab {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/studio' || clean === '/studio/index') return 'overview';
  const match = /^\/studio\/([a-z-]+)$/.exec(clean);
  const key = match?.[1];
  return key && (STUDIO_TABS as readonly string[]).includes(key) ? (key as StudioTab) : 'overview';
}

export function pathForTab(tab: StudioTab): string {
  return tab === 'overview' ? '/studio' : `/studio/${tab}`;
}

export interface MutateInit {
  method?: 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
}

export interface StudioApi {
  data: Bootstrap;
  /** The currently active tab, synced with the browser URL. */
  tab: StudioTab;
  /** True while at least one mutation is in flight. */
  busy: boolean;
  navigate: (path: string) => void;
  toast: (message: string, kind?: ToastKind) => void;
  /**
   * Send a write request. On success the bootstrap snapshot is refetched and
   * the parsed response returned. On failure an error toast is shown (unless
   * `silent` is set) and null is returned.
   */
  mutate: <T = unknown>(
    path: string,
    init?: MutateInit,
    options?: { optimistic?: (data: Bootstrap) => Bootstrap; silent?: boolean },
  ) => Promise<T | null>;
  refresh: () => Promise<void>;
}

export const StudioContext = createContext<StudioApi | null>(null);

export function useStudio(): StudioApi {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioContext');
  return ctx;
}
