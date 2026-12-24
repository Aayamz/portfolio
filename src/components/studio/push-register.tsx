// Browser-side Web Push registration for the studio owner. The VAPID public
// key and configuration flag come from the bootstrap payload (`data.push`), so
// nothing is requested until the snapshot has loaded.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useStudio } from './context';
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushUiState,
  pushSupported,
  registerStudioServiceWorker,
  type NotificationPermissionState,
  type PushPoster,
  type PushUiState,
} from './push-client';

export interface PushRegistration {
  supported: boolean;
  configured: boolean;
  permission: NotificationPermissionState;
  subscribed: boolean;
  busy: boolean;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
}

const EMPTY_UI: PushUiState = {
  supported: false,
  permission: 'unsupported',
  subscribed: false,
  endpoint: null,
};

const PushRegistrationContext = createContext<PushRegistration | null>(null);

export function usePushRegistration(): PushRegistration {
  const ctx = useContext(PushRegistrationContext);
  if (!ctx) throw new Error('usePushRegistration must be used inside PushProvider');
  return ctx;
}

export function PushProvider({ children }: { children: ReactNode }) {
  const { data, mutate, toast } = useStudio();
  const publicKey = data.push.publicKey;
  const configured = Boolean(data.push.configured && publicKey);

  const [ui, setUi] = useState<PushUiState>(EMPTY_UI);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const post = useCallback<PushPoster>(
    async (path, body) => {
      const result = await mutate(path, { method: 'POST', body }, { silent: true });
      if (result === null) throw new Error('The server could not save this push subscription.');
      return result;
    },
    [mutate],
  );

  // Register the service worker on boot and silently refresh an existing
  // subscription when notification permission was already granted. We never
  // prompt for permission without a click.
  useEffect(() => {
    if (!pushSupported()) return;
    let cancelled = false;
    void (async () => {
      await registerStudioServiceWorker();
      const initial = await getPushUiState();
      if (cancelled) return;
      setUi(initial);
      if (initial.permission === 'granted' && publicKey) {
        const result = await enablePushNotifications(publicKey, post);
        if (!cancelled && result.ok) setUi(await getPushUiState());
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [publicKey, post]);

  const enable = useCallback(async () => {
    if (busyRef.current) return;
    if (!publicKey) {
      toast('Push notifications are not configured on the server yet.', 'error');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await enablePushNotifications(publicKey, post);
      if (result.ok) {
        setUi(await getPushUiState());
        toast('Notifications enabled on this device', 'success');
      } else {
        toast(result.error, 'error');
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [publicKey, post, toast]);

  const disable = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await disablePushNotifications(post);
      if (result.ok) {
        setUi(await getPushUiState());
        toast('Notifications turned off on this device', 'info');
      } else {
        toast(result.error, 'error');
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [post, toast]);

  const value = useMemo<PushRegistration>(
    () => ({
      supported: ui.supported,
      configured,
      permission: ui.permission,
      subscribed: ui.subscribed,
      busy,
      enable,
      disable,
    }),
    [ui.supported, ui.permission, ui.subscribed, configured, busy, enable, disable],
  );

  return <PushRegistrationContext.Provider value={value}>{children}</PushRegistrationContext.Provider>;
}
