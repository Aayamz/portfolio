import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bootstrap } from '../../../lib/studio/types';
import { ApiError } from '../client';
import StudioMount from '../StudioMount';
import {
  makeActivity,
  makeBootstrap,
  makeTask,
} from './test-utils';

const clientMocks = vi.hoisted(() => ({
  fetchBootstrap: vi.fn(),
  apiRequest: vi.fn(),
}));

vi.mock('../client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../client')>();
  return {
    ...actual,
    fetchBootstrap: (...args: unknown[]) => clientMocks.fetchBootstrap(...args),
    apiRequest: (...args: unknown[]) => clientMocks.apiRequest(...args),
  };
});

let assignMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  clientMocks.fetchBootstrap.mockReset();
  clientMocks.apiRequest.mockReset();
  clientMocks.fetchBootstrap.mockResolvedValue(makeBootstrap());
  clientMocks.apiRequest.mockResolvedValue({ ok: true });
  window.history.replaceState({}, '', '/studio');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const realLocation = window.location;
  assignMock = vi.fn();
  vi.stubGlobal('location', {
    assign: assignMock,
    get pathname() {
      return realLocation.pathname;
    },
    get href() {
      return realLocation.href;
    },
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function waitForShell() {
  await waitFor(() =>
    expect(screen.getByRole('heading', { level: 1, name: /Good afternoon, Aayam/ })).toBeTruthy(),
  );
}

async function mountAndOpenActivity() {
  render(<StudioMount />);
  await waitForShell();
  fireEvent.click(screen.getByRole('link', { name: /Activity/ }));
  await waitFor(() =>
    expect(screen.getByRole('heading', { level: 1, name: 'Activity' })).toBeTruthy(),
  );
}

describe('StudioMount bootstrap and shell', () => {
  it('shows a loading skeleton, then the app, and aborts on unmount', async () => {
    let resolveBoot!: (value: Bootstrap) => void;
    clientMocks.fetchBootstrap.mockImplementationOnce(
      () =>
        new Promise<Bootstrap>((resolve) => {
          resolveBoot = resolve;
        }),
    );
    const { unmount } = render(<StudioMount />);
    expect(screen.getByText('Loading your studio…')).toBeTruthy();
    expect(document.querySelector('.st-boot-card')!.getAttribute('aria-busy')).toBe('true');
    const signal = clientMocks.fetchBootstrap.mock.calls[0][0] as AbortSignal;
    expect(signal).toBeInstanceOf(AbortSignal);

    await act(async () => {
      resolveBoot(makeBootstrap());
    });
    await waitForShell();
    expect(signal.aborted).toBe(false);
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it('starts on the initialTab prop', async () => {
    render(<StudioMount initialTab="tasks" />);
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Tasks' })).toBeTruthy(),
    );
    const nav = screen.getByRole('navigation', { name: 'Studio modules' });
    expect(nav.querySelector('a[aria-current="page"]')!.textContent).toBe('Tasks');
  });

  it('shows a bootstrap error, retries into the app, and offers sign in again', async () => {
    clientMocks.fetchBootstrap
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce(makeBootstrap());
    render(<StudioMount />);
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByText('Could not open the studio')).toBeTruthy();
    expect(screen.getByText('Network down')).toBeTruthy();
    expect(clientMocks.fetchBootstrap).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitForShell();
    expect(clientMocks.fetchBootstrap).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();

    cleanup();
    clientMocks.fetchBootstrap.mockReset();
    clientMocks.fetchBootstrap.mockRejectedValueOnce(new Error('Nope'));
    render(<StudioMount />);
    await waitFor(() => expect(screen.getByText('Nope')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
    expect(assignMock).toHaveBeenCalledWith('/studio/login');
  });

  it('redirects to login when bootstrap returns 401', async () => {
    clientMocks.fetchBootstrap.mockRejectedValueOnce(
      new ApiError(401, 'unauthorized', 'Session expired'),
    );
    render(<StudioMount />);
    await waitFor(() =>
      expect(screen.getByText('Your session expired. Redirecting to GitHub sign-in…')).toBeTruthy(),
    );
    expect(assignMock).toHaveBeenCalledWith('/studio/login');
  });

  it('describes unknown and empty bootstrap errors generically', async () => {
    clientMocks.fetchBootstrap.mockRejectedValueOnce('raw failure');
    render(<StudioMount />);
    await waitFor(() =>
      expect(screen.getByText('Something went wrong while talking to the studio.')).toBeTruthy(),
    );

    cleanup();
    clientMocks.fetchBootstrap.mockRejectedValueOnce(new Error(''));
    render(<StudioMount />);
    await waitFor(() =>
      expect(screen.getByText('Something went wrong while talking to the studio.')).toBeTruthy(),
    );
  });

  it('ignores an aborted bootstrap request after unmount', async () => {
    clientMocks.fetchBootstrap.mockImplementationOnce(
      (signal?: AbortSignal) =>
        new Promise<Bootstrap>((_resolve, reject) => {
          signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );
    const { unmount } = render(<StudioMount />);
    unmount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(clientMocks.fetchBootstrap).toHaveBeenCalledTimes(1);
  });

  it('navigates studio tabs with history, scrolls to top, and follows popstate', async () => {
    render(<StudioMount />);
    await waitForShell();
    const pushState = vi.spyOn(window.history, 'pushState');

    fireEvent.click(screen.getByRole('link', { name: /Tasks/ }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Tasks' })).toBeTruthy(),
    );
    expect(window.location.pathname).toBe('/studio/tasks');
    expect(pushState).toHaveBeenCalledWith({}, '', '/studio/tasks');
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);

    fireEvent.click(screen.getByRole('link', { name: /Tasks/ }));
    expect(pushState).toHaveBeenCalledTimes(1);

    window.history.pushState({}, '', '/studio/activity');
    fireEvent(window, new PopStateEvent('popstate'));
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Activity' })).toBeTruthy(),
    );
  });

  it('still navigates when scrolling throws', async () => {
    render(<StudioMount />);
    await waitForShell();
    (window.scrollTo as unknown as { mockImplementationOnce: (fn: () => void) => void }).mockImplementationOnce(
      () => {
        throw new Error('no scroll');
      },
    );
    fireEvent.click(screen.getByRole('link', { name: /Tasks/ }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Tasks' })).toBeTruthy(),
    );
  });
});

describe('StudioMount refresh', () => {
  it('shows progress while refreshing and renders the new snapshot', async () => {
    let resolveRefresh!: (value: Bootstrap) => void;
    clientMocks.fetchBootstrap
      .mockResolvedValueOnce(makeBootstrap())
      .mockImplementationOnce(
        () =>
          new Promise<Bootstrap>((resolve) => {
            resolveRefresh = resolve;
          }),
      );
    await mountAndOpenActivity();

    fireEvent.click(screen.getByRole('button', { name: /^Refresh$/ }));
    const busy = screen.getByRole('button', { name: /Refreshing…/ }) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);

    resolveRefresh(makeBootstrap({ activity: [makeActivity({ summary: 'Fresh event' })] }));
    await waitFor(() => expect(screen.getByText('Fresh event')).toBeTruthy());
    expect(screen.getByRole('button', { name: /^Refresh$/ })).toBeTruthy();
    expect(clientMocks.fetchBootstrap).toHaveBeenCalledTimes(2);
  });

  it('toasts refresh failures', async () => {
    await mountAndOpenActivity();
    clientMocks.fetchBootstrap.mockRejectedValueOnce(new Error('Refresh broke'));
    fireEvent.click(screen.getByRole('button', { name: /^Refresh$/ }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('Refresh broke'),
    );
    expect(screen.getByRole('button', { name: /^Refresh$/ })).toBeTruthy();
  });

  it('redirects on a 401 refresh', async () => {
    await mountAndOpenActivity();
    clientMocks.fetchBootstrap.mockRejectedValueOnce(
      new ApiError(401, 'unauthorized', 'expired'),
    );
    fireEvent.click(screen.getByRole('button', { name: /^Refresh$/ }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain(
        'Your session expired. Sign in again with GitHub.',
      ),
    );
    expect(assignMock).toHaveBeenCalledWith('/studio/login');
  });

  it('ignores aborted refresh requests', async () => {
    await mountAndOpenActivity();
    clientMocks.fetchBootstrap.mockRejectedValueOnce(
      Object.assign(new Error('aborted'), { name: 'AbortError' }),
    );
    fireEvent.click(screen.getByRole('button', { name: /^Refresh$/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Refresh$/ })).toBeTruthy());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('StudioMount mutate', () => {
  it('sends a mutation, refreshes bootstrap, and returns the result', async () => {
    clientMocks.fetchBootstrap
      .mockResolvedValueOnce(makeBootstrap())
      .mockResolvedValueOnce(makeBootstrap({ tasks: [makeTask({ title: 'New task' })] }));
    clientMocks.apiRequest.mockResolvedValueOnce({ id: 't1' });
    render(<StudioMount />);
    await waitForShell();

    fireEvent.change(screen.getByLabelText('Add a task for today'), {
      target: { value: 'New task' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() =>
      expect(clientMocks.apiRequest).toHaveBeenCalledWith('/tasks', {
        method: 'POST',
        body: { title: 'New task', due_date: '2026-12-24' },
      }),
    );
    await waitFor(() => expect(clientMocks.fetchBootstrap).toHaveBeenCalledTimes(2));
    expect(screen.getByText('New task')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('Added to today'),
    );
  });

  it('toasts a failed mutation and lets the component handle null', async () => {
    clientMocks.apiRequest.mockRejectedValueOnce(new Error('Write failed'));
    render(<StudioMount />);
    await waitForShell();

    const input = screen.getByLabelText('Add a task for today') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Bad task' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('Write failed'),
    );
    await waitFor(() => expect(input.value).toBe('Bad task'));
    expect(clientMocks.fetchBootstrap).toHaveBeenCalledTimes(1);
  });

  it('redirects when a mutation returns 401', async () => {
    clientMocks.apiRequest.mockRejectedValueOnce(
      new ApiError(401, 'unauthorized', 'expired'),
    );
    render(<StudioMount />);
    await waitForShell();

    const input = screen.getByLabelText('Add a task for today') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Session expired' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain(
        'Your session expired. Sign in again with GitHub.',
      ),
    );
    expect(assignMock).toHaveBeenCalledWith('/studio/login');
    await waitFor(() => expect(input.value).toBe('Session expired'));
  });

  it('toasts when a save succeeds but the follow-up refresh fails', async () => {
    clientMocks.fetchBootstrap
      .mockResolvedValueOnce(makeBootstrap())
      .mockRejectedValueOnce(new Error('Reload broke'));
    clientMocks.apiRequest.mockResolvedValueOnce({ id: 't1' });
    render(<StudioMount />);
    await waitForShell();

    fireEvent.change(screen.getByLabelText('Add a task for today'), {
      target: { value: 'Saved task' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain(
        'Saved, but the studio could not refresh. Reload to see the latest.',
      ),
    );
    expect(screen.getByRole('status').textContent).toContain('Added to today');
    expect(clientMocks.fetchBootstrap).toHaveBeenCalledTimes(2);
  });

  it('suppresses the refresh toast when the follow-up refresh is aborted', async () => {
    clientMocks.fetchBootstrap
      .mockResolvedValueOnce(makeBootstrap())
      .mockRejectedValueOnce(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    clientMocks.apiRequest.mockResolvedValueOnce({ id: 't1' });
    render(<StudioMount />);
    await waitForShell();

    fireEvent.change(screen.getByLabelText('Add a task for today'), {
      target: { value: 'Saved quietly' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('Added to today'),
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(clientMocks.fetchBootstrap).toHaveBeenCalledTimes(2);
  });

  it('rolls back optimistic updates by refetching bootstrap on failure', async () => {
    const initial = makeBootstrap({
      tasks: [makeTask({ id: 't1', title: 'Ship it', due_date: '2026-12-24' })],
    });
    clientMocks.fetchBootstrap
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(initial);
    clientMocks.apiRequest.mockRejectedValueOnce(new Error('Tick failed'));
    render(<StudioMount />);
    await waitForShell();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Complete Ship it' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('Tick failed'),
    );
    expect(clientMocks.fetchBootstrap).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('checkbox', { name: 'Complete Ship it' }).getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  it('keeps the optimistic state when rollback refetch also fails', async () => {
    const initial = makeBootstrap({
      tasks: [makeTask({ id: 't1', title: 'Ship it', due_date: '2026-12-24' })],
    });
    clientMocks.fetchBootstrap
      .mockResolvedValueOnce(initial)
      .mockRejectedValueOnce(new Error('rollback failed'));
    clientMocks.apiRequest.mockRejectedValueOnce(new Error('Tick failed'));
    render(<StudioMount />);
    await waitForShell();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Complete Ship it' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('Tick failed'),
    );
    expect(clientMocks.fetchBootstrap).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('checkbox', { name: 'Complete Ship it' })).toBeNull();
    expect(screen.queryByText('Ship it')).toBeNull();
  });
});

describe('StudioMount toasts', () => {
  it('keeps at most four toasts and dismisses them on request', async () => {
    render(<StudioMount />);
    await waitForShell();
    const input = screen.getByLabelText('Add a task for today');

    for (let index = 1; index <= 5; index += 1) {
      fireEvent.change(input, { target: { value: `Task ${index}` } });
      fireEvent.click(screen.getByRole('button', { name: 'Add' }));
      await waitFor(() =>
        expect(clientMocks.apiRequest).toHaveBeenCalledTimes(index),
      );
    }

    await waitFor(() =>
      expect(
        screen
          .getAllByRole('status')
          .filter((node) => node.textContent?.includes('Added to today')).length,
      ).toBe(4),
    );
    const dismissButtons = screen.getAllByRole('button', { name: 'Dismiss notification' });
    expect(dismissButtons.length).toBe(4);
    fireEvent.click(dismissButtons[0]);
    expect(
      screen
        .getAllByRole('status')
        .filter((node) => node.textContent?.includes('Added to today')).length,
    ).toBe(3);
  });

  it('auto-dismisses error toasts after six seconds', async () => {
    vi.useFakeTimers();
    clientMocks.fetchBootstrap.mockResolvedValue(makeBootstrap());
    clientMocks.apiRequest.mockRejectedValue(new Error('Boom'));
    const { unmount } = render(<StudioMount />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole('heading', { level: 1, name: /Good afternoon/ })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Add a task for today'), {
      target: { value: 'Will fail' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole('alert').textContent).toContain('Boom');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5999);
    });
    expect(screen.getByRole('alert').textContent).toContain('Boom');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(screen.queryByRole('alert')).toBeNull();
    unmount();
  });

  it('auto-dismisses success toasts after 3.8 seconds and clears timers on unmount', async () => {
    vi.useFakeTimers();
    clientMocks.fetchBootstrap.mockResolvedValue(makeBootstrap());
    clientMocks.apiRequest.mockResolvedValue({ id: 't1' });
    const { unmount } = render(<StudioMount />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    fireEvent.change(screen.getByLabelText('Add a task for today'), {
      target: { value: 'Will succeed' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole('status').textContent).toContain('Added to today');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3799);
    });
    expect(screen.getByRole('status').textContent).toContain('Added to today');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(screen.queryByRole('status')).toBeNull();
    unmount();
  });
});
