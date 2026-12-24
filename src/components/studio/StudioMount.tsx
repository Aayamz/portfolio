// Client entry for every /studio page. Loads the bootstrap snapshot, provides
// the StudioContext (data + mutations + toasts + tab navigation) and renders
// the app shell. Mounted with `client:only="react"`.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Bootstrap } from '../../lib/studio/types';
import { App } from './App';
import { ApiError, apiRequest, fetchBootstrap, isAbort } from './client';
import {
  StudioContext,
  tabFromPath,
  type MutateInit,
  type StudioApi,
  type StudioTab,
  type ToastKind,
} from './context';
import { Button, Skeleton } from './ui';

interface StudioMountProps {
  initialTab?: StudioTab;
}

interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

function describeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong while talking to the studio.';
}

export default function StudioMount({ initialTab = 'overview' }: StudioMountProps) {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<StudioTab>(initialTab);
  const [busyCount, setBusyCount] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(0);
  const timers = useRef(new Map<number, number>());
  const activeTabRef = useRef(tab);
  activeTabRef.current = tab;

  /* ------------------------------- Toasts -------------------------------- */

  const dismissToast = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((list) => list.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = (toastSeq.current += 1);
    setToasts((list) => [...list.slice(-3), { id, message, kind }]);
    const timer = window.setTimeout(
      () => {
        timers.current.delete(id);
        setToasts((list) => list.filter((item) => item.id !== id));
      },
      kind === 'error' ? 6000 : 3800,
    );
    timers.current.set(id, timer);
  }, []);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) window.clearTimeout(timer);
      pending.clear();
    };
  }, []);

  /* ------------------------------ Bootstrap ------------------------------ */

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const next = await fetchBootstrap(controller.signal);
        if (controller.signal.aborted) return;
        setData(next);
        setError(null);
      } catch (err) {
        if (isAbort(err) || controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          setError('Your session expired. Redirecting to GitHub sign-in…');
          window.location.assign('/studio/login');
          return;
        }
        setError(describeError(err));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [attempt]);

  /* ------------------------------ Navigation ----------------------------- */

  const navigate = useCallback((path: string) => {
    if (path === '/studio' || path.startsWith('/studio/')) {
      if (window.location.pathname !== path) {
        window.history.pushState({}, '', path);
      }
      setTab(tabFromPath(path));
      try {
        window.scrollTo(0, 0);
      } catch {
        // Scrolling is best-effort (e.g. in test environments).
      }
      return;
    }
    window.location.assign(path);
  }, []);

  useEffect(() => {
    const onPopState = () => setTab(tabFromPath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  /* ------------------------------- Requests ------------------------------ */

  const refresh = useCallback(async () => {
    try {
      const next = await fetchBootstrap();
      setData(next);
      setError(null);
    } catch (err) {
      if (isAbort(err)) return;
      if (err instanceof ApiError && err.status === 401) {
        toast('Your session expired. Sign in again with GitHub.', 'error');
        window.location.assign('/studio/login');
        return;
      }
      toast(describeError(err), 'error');
    }
  }, [toast]);

  const mutate = useCallback(
    async <T,>(
      path: string,
      init: MutateInit = {},
      options?: { optimistic?: (data: Bootstrap) => Bootstrap; silent?: boolean },
    ): Promise<T | null> => {
      const method = init.method ?? 'POST';
      setBusyCount((count) => count + 1);
      if (options?.optimistic) {
        setData((prev) => (prev ? options.optimistic!(prev) : prev));
      }
      try {
        const result = await apiRequest<T>(path, { method, body: init.body });
        try {
          const next = await fetchBootstrap();
          setData(next);
          setError(null);
        } catch (refreshError) {
          if (!isAbort(refreshError) && !options?.silent) {
            toast('Saved, but the studio could not refresh. Reload to see the latest.', 'error');
          }
        }
        return result;
      } catch (err) {
        if (options?.optimistic) {
          try {
            const next = await fetchBootstrap();
            setData(next);
          } catch {
            // Keep the optimistic snapshot if the reload also fails.
          }
        }
        if (err instanceof ApiError && err.status === 401) {
          toast('Your session expired. Sign in again with GitHub.', 'error');
          window.location.assign('/studio/login');
          return null;
        }
        if (!options?.silent) toast(describeError(err), 'error');
        return null;
      } finally {
        setBusyCount((count) => Math.max(0, count - 1));
      }
    },
    [toast],
  );

  const value = useMemo<StudioApi | null>(
    () =>
      data
        ? {
            data,
            tab,
            busy: busyCount > 0,
            navigate,
            toast,
            mutate,
            refresh,
          }
        : null,
    [data, tab, busyCount, navigate, toast, mutate, refresh],
  );

  /* -------------------------------- Render ------------------------------- */

  if (!value) {
    return (
      <div className="st-boot">
        {loading && !error ? (
          <div className="st-boot-card st-card" aria-busy="true" aria-live="polite">
            <div className="st-boot-brand">
              <span className="st-brand-mark" aria-hidden="true">
                S
              </span>
              <span className="st-brand-name">Studio</span>
            </div>
            <Skeleton height={12} width="36%" />
            <Skeleton height={30} width="60%" />
            <Skeleton height={14} width="82%" />
            <Skeleton height={92} radius={14} />
            <span className="st-sr-only">Loading your studio…</span>
          </div>
        ) : (
          <div className="st-boot-card st-card" role="alert">
            <div className="st-boot-brand">
              <span className="st-brand-mark" aria-hidden="true">
                S
              </span>
              <span className="st-brand-name">Studio</span>
            </div>
            <h1 className="st-h2">Could not open the studio</h1>
            <p className="st-muted">{error ?? 'Something went wrong while loading your studio.'}</p>
            <div className="st-boot-actions">
              <Button
                variant="primary"
                onClick={() => {
                  setError(null);
                  setLoading(true);
                  setAttempt((count) => count + 1);
                }}
              >
                Try again
              </Button>
              <Button onClick={() => window.location.assign('/studio/login')}>Sign in again</Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <StudioContext.Provider value={value}>
      <App />
      <div className="st-toasts" role="region" aria-label="Notifications">
        {toasts.map((item) => (
          <div
            key={item.id}
            className={`st-toast st-toast-${item.kind}`}
            role={item.kind === 'error' ? 'alert' : 'status'}
          >
            <span className="st-toast-text">{item.message}</span>
            <button
              type="button"
              className="st-toast-close"
              aria-label="Dismiss notification"
              onClick={() => dismissToast(item.id)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </StudioContext.Provider>
  );
}
