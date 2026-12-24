import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActivityTab } from '../ActivityTab';
import { makeActivity, makeBootstrap, makeStudioApi, renderWithStudio } from './test-utils';

afterEach(cleanup);

function renderActivity(overrides: Parameters<typeof makeBootstrap>[0] = {}, refresh = vi.fn(async () => undefined)) {
  const api = makeStudioApi({ data: makeBootstrap(overrides), refresh });
  renderWithStudio(<ActivityTab />, api);
  return api;
}

describe('ActivityTab', () => {
  it('shows the empty state when there is no activity', () => {
    renderActivity();
    expect(screen.getByRole('heading', { level: 1, name: 'Activity' })).toBeTruthy();
    expect(screen.getByText('No activity yet.')).toBeTruthy();
    expect(
      screen.getByText('Activity shows up here as you and your agents make changes in the studio.'),
    ).toBeTruthy();
    expect(document.querySelector('.st-result-line')!.textContent).toContain('Showing 0 of 0 recent events');
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['All0', 'You0', 'Agents0']);
  });

  it('renders owner and agent events with badges and IST timestamps', () => {
    renderActivity({
      activity: [
        makeActivity({
          id: 'ev1',
          agent_id: null,
          actor: 'owner',
          type: 'task.created',
          summary: 'Created task: Ship the landing page',
          created_at: '2026-12-24T06:00:00.000Z',
        }),
        makeActivity({
          id: 'ev2',
          agent_id: 'ag1',
          actor: 'outreach-scout',
          type: 'prospect.researched',
          summary: 'Researched Kama Ayurveda',
          created_at: '2026-12-23T18:45:00.000Z',
        }),
      ],
    });

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['All2', 'You1', 'Agents1']);
    expect(document.querySelector('.st-result-line')!.textContent).toContain('Showing 2 of 2 recent events');
    expect(screen.getByText('Created task: Ship the landing page')).toBeTruthy();
    expect(screen.getByText('Researched Kama Ayurveda')).toBeTruthy();
    expect(screen.getByText('task.created')).toBeTruthy();
    expect(screen.getByText('prospect.researched')).toBeTruthy();
    expect(screen.getByText('owner')).toBeTruthy();
    expect(screen.getByText('outreach-scout')).toBeTruthy();
    expect(screen.getAllByText('You').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Agent').length).toBeGreaterThan(0);

    const times = document.querySelectorAll('time.st-activity-when');
    expect(times.length).toBe(2);
    expect(times[0].getAttribute('dateTime')).toBe('2026-12-24T06:00:00.000Z');
    expect(times[0].textContent).toMatch(/IST$/);
  });

  it('filters by owner and agents and explains when a filter is empty', () => {
    renderActivity({
      activity: [
        makeActivity({ id: 'ev1', agent_id: null, summary: 'Owner event' }),
        makeActivity({ id: 'ev2', agent_id: 'ag1', actor: 'agent', summary: 'Agent event' }),
      ],
    });

    fireEvent.click(screen.getByRole('tab', { name: /^You/ }));
    expect(screen.getByText('Owner event')).toBeTruthy();
    expect(screen.queryByText('Agent event')).toBeNull();
    expect(document.querySelector('.st-result-line')!.textContent).toContain('Showing 1 of 2 recent events');

    fireEvent.click(screen.getByRole('tab', { name: /^Agents/ }));
    expect(screen.getByText('Agent event')).toBeTruthy();
    expect(screen.queryByText('Owner event')).toBeNull();
    expect(screen.getByRole('tab', { name: /^Agents/ }).getAttribute('aria-selected')).toBe('true');

    cleanup();
    renderActivity({ activity: [makeActivity({ id: 'ev1', agent_id: null, summary: 'Only owner' })] });
    fireEvent.click(screen.getByRole('tab', { name: /^Agents/ }));
    expect(screen.getByText('No events for this filter.')).toBeTruthy();
    expect(screen.getByText('Try a different filter.')).toBeTruthy();
    expect(document.querySelector('.st-result-line')!.textContent).toContain('Showing 0 of 1 recent events');
  });

  it('refreshes the feed and blocks duplicate refreshes while in flight', async () => {
    let resolveRefresh!: () => void;
    const refresh = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRefresh = resolve;
        }),
    );
    renderActivity({}, refresh as never);
    const button = screen.getByRole('button', { name: /Refresh/ }) as HTMLButtonElement;
    fireEvent.click(button);

    const busyButton = screen.getByRole('button', { name: /Refreshing…/ }) as HTMLButtonElement;
    expect(busyButton.disabled).toBe(true);
    expect(refresh).toHaveBeenCalledTimes(1);

    resolveRefresh();
    await waitFor(() => expect(screen.getByRole('button', { name: /Refresh/ })).toBeTruthy());
    expect((screen.getByRole('button', { name: /Refresh/ }) as HTMLButtonElement).disabled).toBe(false);
  });
});
