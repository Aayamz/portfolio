// Activity tab: the latest audit trail across the studio and its agents.

import { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { formatDateTimeIst, timeAgo } from '../../lib/studio/format';
import { useStudio } from './context';
import { Badge, Button, EmptyState, Segmented, type SegmentedOption } from './ui';

type ActivityFilter = 'all' | 'owner' | 'agents';

export function ActivityTab() {
  const { data, refresh } = useStudio();
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [refreshing, setRefreshing] = useState(false);

  const counts = useMemo(() => {
    const agents = data.activity.filter((event) => event.agent_id !== null).length;
    return { all: data.activity.length, owner: data.activity.length - agents, agents };
  }, [data.activity]);

  const visible = useMemo(() => {
    if (filter === 'agents') return data.activity.filter((event) => event.agent_id !== null);
    if (filter === 'owner') return data.activity.filter((event) => event.agent_id === null);
    return data.activity;
  }, [data.activity, filter]);

  const options: SegmentedOption<ActivityFilter>[] = [
    { value: 'all', label: 'All', count: counts.all },
    { value: 'owner', label: 'You', count: counts.owner },
    { value: 'agents', label: 'Agents', count: counts.agents },
  ];

  async function reload() {
    if (refreshing) return;
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  return (
    <section className="st-tab st-fade" aria-labelledby="st-activity-title">
      <header className="st-page-head">
        <div>
          <p className="st-eyebrow">What changed lately</p>
          <h1 id="st-activity-title" className="st-h1">
            Activity
          </h1>
        </div>
        <Button onClick={() => void reload()} disabled={refreshing}>
          <RefreshCw size={14} aria-hidden="true" /> {refreshing ? 'Refreshing…' : 'Refresh'}
        </Button>
      </header>

      <div className="st-toolbar st-toolbar-wrap">
        <div className="st-scroll-x">
          <Segmented options={options} value={filter} onChange={setFilter} label="Activity actor filter" />
        </div>
      </div>

      <p className="st-result-line">
        Showing <strong>{visible.length}</strong> of {data.activity.length} recent events, newest first.
      </p>

      {visible.length === 0 ? (
        <div className="st-card">
          <EmptyState
            title={data.activity.length === 0 ? 'No activity yet.' : 'No events for this filter.'}
            hint={
              data.activity.length === 0
                ? 'Activity shows up here as you and your agents make changes in the studio.'
                : 'Try a different filter.'
            }
          />
        </div>
      ) : (
        <div className="st-card st-list-card">
          <ol className="st-activity-list">
            {visible.map((event) => (
              <li key={event.id} className="st-activity-row">
                <Badge tone={event.agent_id ? 'blue' : 'gold'}>{event.agent_id ? 'Agent' : 'You'}</Badge>
                <div className="st-activity-body">
                  <p className="st-activity-summary">{event.summary}</p>
                  <p className="st-activity-meta">
                    <span className="st-mono">{event.type}</span>
                    <span>{event.actor}</span>
                    <span title={formatDateTimeIst(event.created_at)}>{timeAgo(event.created_at)}</span>
                  </p>
                </div>
                <time className="st-activity-when" dateTime={event.created_at}>
                  {formatDateTimeIst(event.created_at)} IST
                </time>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
