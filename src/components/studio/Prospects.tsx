// Prospects tab: a dense operator table on desktop, tappable cards on a phone.
// Stage can be moved inline; everything else lives in the edit dialog.

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarClock, Pencil, Plus, Search } from 'lucide-react';
import {
  OFFER_LABELS,
  PRIORITY_LABELS,
  STAGE_LABELS,
  formatDateShort,
} from '../../lib/studio/format';
import {
  OFFERS,
  PROSPECT_STAGES,
  type Offer,
  type Prospect,
  type ProspectPriority,
  type ProspectStage,
} from '../../lib/studio/types';
import { useStudio } from './context';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  Select,
  Textarea,
  emptyToNull,
  type BadgeTone,
} from './ui';

function stageTone(stage: ProspectStage): BadgeTone {
  if (stage === 'won') return 'green';
  if (stage === 'lost') return 'muted';
  if (stage === 'call_booked' || stage === 'replied' || stage === 'follow_up') return 'gold';
  if (stage === 'contacted') return 'blue';
  return 'neutral';
}

function priorityTone(priority: ProspectPriority): BadgeTone {
  if (priority === 'A') return 'gold';
  if (priority === 'B') return 'blue';
  return 'muted';
}

function isFollowUpDue(prospect: Prospect, today: string): boolean {
  return (
    prospect.next_follow_up !== null &&
    prospect.next_follow_up <= today &&
    prospect.stage !== 'won' &&
    prospect.stage !== 'lost'
  );
}

function ProspectFormModal({
  open,
  onClose,
  prospect,
}: {
  open: boolean;
  onClose: () => void;
  prospect: Prospect | null;
}) {
  const { mutate } = useStudio();
  const [name, setName] = useState('');
  const [segment, setSegment] = useState('');
  const [score, setScore] = useState('0');
  const [stage, setStage] = useState<ProspectStage>('new');
  const [priority, setPriority] = useState<ProspectPriority>('B');
  const [offer, setOffer] = useState<Offer>('dashboard');
  const [nextFollowUp, setNextFollowUp] = useState('');
  const [lastContacted, setLastContacted] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(prospect?.name ?? '');
    setSegment(prospect?.segment ?? '');
    setScore(String(prospect?.score ?? 0));
    setStage(prospect?.stage ?? 'new');
    setPriority(prospect?.priority ?? 'B');
    setOffer(prospect?.offer ?? 'dashboard');
    setNextFollowUp(prospect?.next_follow_up ?? '');
    setLastContacted(prospect?.last_contacted_on ?? '');
    setNotes(prospect?.notes ?? '');
    setSaving(false);
  }, [open, prospect]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    const body = {
      name: name.trim(),
      segment,
      score: Math.max(0, Math.min(100, Math.round(Number(score) || 0))),
      stage,
      priority,
      offer,
      notes,
      next_follow_up: emptyToNull(nextFollowUp),
      last_contacted_on: emptyToNull(lastContacted),
    };
    const result = prospect
      ? await mutate(`/prospects/${prospect.id}`, { method: 'PATCH', body })
      : await mutate('/prospects', { method: 'POST', body });
    setSaving(false);
    if (result) onClose();
  }

  async function remove() {
    if (!prospect) return;
    if (!window.confirm(`Remove prospect “${prospect.name}”? This cannot be undone.`)) return;
    setSaving(true);
    const result = await mutate(`/prospects/${prospect.id}`, { method: 'DELETE' });
    setSaving(false);
    if (result) onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={prospect ? 'Edit prospect' : 'New prospect'}
      wide
      footer={
        <>
          {prospect ? (
            <Button variant="danger" onClick={remove} disabled={saving}>
              Delete
            </Button>
          ) : (
            <Button onClick={onClose} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button variant="primary" type="submit" form="st-prospect-form" disabled={saving || !name.trim()}>
            {saving ? 'Saving…' : prospect ? 'Save prospect' : 'Add prospect'}
          </Button>
        </>
      }
    >
      <form id="st-prospect-form" className="st-form" onSubmit={submit}>
        <div className="st-form-row">
          <Field label="Name">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Business or person"
              maxLength={200}
              required
              autoFocus
            />
          </Field>
          <Field label="Segment">
            <Input
              value={segment}
              onChange={(e) => setSegment(e.target.value)}
              placeholder="D2C skincare, fitness coach…"
              maxLength={200}
            />
          </Field>
        </div>
        <div className="st-form-row st-form-row-3">
          <Field label="Stage">
            <Select value={stage} onChange={(e) => setStage(e.target.value as ProspectStage)}>
              {(PROSPECT_STAGES as ProspectStage[]).map((key) => (
                <option key={key} value={key}>
                  {STAGE_LABELS[key]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priority">
            <Select value={priority} onChange={(e) => setPriority(e.target.value as ProspectPriority)}>
              <option value="A">A · hot</option>
              <option value="B">B · warm</option>
              <option value="C">C · later</option>
            </Select>
          </Field>
          <Field label="Score (0–100)">
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              value={score}
              onChange={(e) => setScore(e.target.value)}
            />
          </Field>
        </div>
        <div className="st-form-row st-form-row-3">
          <Field label="Offer">
            <Select value={offer} onChange={(e) => setOffer(e.target.value as Offer)}>
              {OFFERS.map((key) => (
                <option key={key} value={key}>
                  {OFFER_LABELS[key]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Next follow-up">
            <Input type="date" value={nextFollowUp} onChange={(e) => setNextFollowUp(e.target.value)} />
          </Field>
          <Field label="Last contacted">
            <Input type="date" value={lastContacted} onChange={(e) => setLastContacted(e.target.value)} />
          </Field>
        </div>
        <Field label="Notes">
          <Textarea
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="What they sell, why they fit, what was sent, what they said…"
            maxLength={5000}
          />
        </Field>
      </form>
    </Modal>
  );
}

function StageSelect({
  prospect,
  label,
  onChange,
}: {
  prospect: Prospect;
  label: string;
  onChange: (stage: ProspectStage) => void;
}) {
  return (
    <Select
      aria-label={label}
      className={`st-select-compact st-stage-select st-stage-${prospect.stage}`}
      value={prospect.stage}
      onChange={(e) => onChange(e.target.value as ProspectStage)}
    >
      {(PROSPECT_STAGES as ProspectStage[]).map((key) => (
        <option key={key} value={key}>
          {STAGE_LABELS[key]}
        </option>
      ))}
    </Select>
  );
}

export function ProspectsTab() {
  const { data, mutate, toast } = useStudio();
  const [query, setQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<'all' | ProspectStage>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | ProspectPriority>('all');
  const [followUpsOnly, setFollowUpsOnly] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Prospect | null>(null);
  const today = data.today;

  const dueCount = useMemo(
    () => data.prospects.filter((p) => isFollowUpDue(p, today)).length,
    [data.prospects, today],
  );

  const countsByStage = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const prospect of data.prospects) counts[prospect.stage] = (counts[prospect.stage] ?? 0) + 1;
    return counts;
  }, [data.prospects]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.prospects.filter((prospect) => {
      if (stageFilter !== 'all' && prospect.stage !== stageFilter) return false;
      if (priorityFilter !== 'all' && prospect.priority !== priorityFilter) return false;
      if (followUpsOnly && !isFollowUpDue(prospect, today)) return false;
      if (q) {
        const haystack = `${prospect.name} ${prospect.segment} ${prospect.notes}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [data.prospects, stageFilter, priorityFilter, followUpsOnly, query, today]);

  async function moveStage(prospect: Prospect, stage: ProspectStage) {
    if (stage === prospect.stage) return;
    const result = await mutate(`/prospects/${prospect.id}`, { method: 'PATCH', body: { stage } });
    if (result) toast(`${prospect.name} → ${STAGE_LABELS[stage]}`, 'success');
  }

  function followUpLabel(prospect: Prospect): string {
    if (!prospect.next_follow_up) return '—';
    if (prospect.stage === 'won' || prospect.stage === 'lost') {
      return formatDateShort(prospect.next_follow_up, today);
    }
    if (prospect.next_follow_up < today) {
      return `${formatDateShort(prospect.next_follow_up, today)} · late`;
    }
    return formatDateShort(prospect.next_follow_up, today);
  }

  return (
    <section className="st-tab st-fade" aria-labelledby="st-prospects-title">
      <header className="st-page-head">
        <div>
          <p className="st-eyebrow">Outreach pipeline</p>
          <h1 id="st-prospects-title" className="st-h1">
            Prospects
          </h1>
        </div>
        <Button variant="primary" onClick={() => setCreating(true)}>
          <Plus size={16} aria-hidden="true" /> New prospect
        </Button>
      </header>

      <div className="st-toolbar st-toolbar-wrap">
        <div className="st-search">
          <Search size={15} aria-hidden="true" />
          <Input
            aria-label="Search prospects"
            placeholder="Search name, segment, notes…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Select
          aria-label="Filter by stage"
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value as 'all' | ProspectStage)}
          className="st-select-compact st-filter-select"
        >
          <option value="all">All stages ({data.prospects.length})</option>
          {(PROSPECT_STAGES as ProspectStage[]).map((key) => (
            <option key={key} value={key}>
              {STAGE_LABELS[key]} ({countsByStage[key] ?? 0})
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as 'all' | ProspectPriority)}
          className="st-select-compact st-filter-select"
        >
          <option value="all">All priorities</option>
          <option value="A">Priority A</option>
          <option value="B">Priority B</option>
          <option value="C">Priority C</option>
        </Select>
        <button
          type="button"
          className={`st-chip-toggle${followUpsOnly ? ' is-active' : ''}`}
          aria-pressed={followUpsOnly}
          onClick={() => setFollowUpsOnly((value) => !value)}
        >
          <CalendarClock size={14} aria-hidden="true" />
          Follow-ups due ({dueCount})
        </button>
      </div>

      <p className="st-result-line">
        Showing <strong>{visible.length}</strong> of {data.prospects.length} prospects
        {dueCount > 0 ? ` · ${dueCount} follow-up${dueCount === 1 ? '' : 's'} due` : ''}
      </p>

      {data.prospects.length === 0 ? (
        <div className="st-card">
          <EmptyState
            title="No prospects yet."
            hint="Add the businesses or people you want to reach. Score them, pick a stage, and set a follow-up date so nothing slips."
            action={
              <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
                <Plus size={14} aria-hidden="true" /> Add a prospect
              </Button>
            }
          />
        </div>
      ) : visible.length === 0 ? (
        <div className="st-card">
          <EmptyState
            title="No prospects match those filters."
            hint="Try clearing the search or switching stage / priority."
            action={
              <Button
                variant="subtle"
                size="sm"
                onClick={() => {
                  setQuery('');
                  setStageFilter('all');
                  setPriorityFilter('all');
                  setFollowUpsOnly(false);
                }}
              >
                Clear filters
              </Button>
            }
          />
        </div>
      ) : (
        <>
          {/* Desktop: dense operator table */}
          <div className="st-card st-table-card st-only-desktop">
            <div className="st-table-scroll">
              <table className="st-table">
                <thead>
                  <tr>
                    <th scope="col">Prospect</th>
                    <th scope="col" className="st-num">
                      Score
                    </th>
                    <th scope="col">Stage</th>
                    <th scope="col">Priority</th>
                    <th scope="col">Offer</th>
                    <th scope="col">Follow-up</th>
                    <th scope="col">Last contact</th>
                    <th scope="col" aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {visible.map((prospect) => {
                    const due = isFollowUpDue(prospect, today);
                    return (
                      <tr key={prospect.id}>
                        <td>
                          <button
                            type="button"
                            className="st-table-name"
                            onClick={() => setEditing(prospect)}
                            title={prospect.notes || prospect.name}
                          >
                            {prospect.name}
                          </button>
                          {prospect.segment ? <span className="st-table-sub">{prospect.segment}</span> : null}
                        </td>
                        <td className="st-num st-mono">{prospect.score}</td>
                        <td>
                          <StageSelect
                            prospect={prospect}
                            label={`Stage for ${prospect.name}`}
                            onChange={(stage) => moveStage(prospect, stage)}
                          />
                        </td>
                        <td>
                          <Badge tone={priorityTone(prospect.priority)}>{prospect.priority}</Badge>
                        </td>
                        <td className="st-muted">{OFFER_LABELS[prospect.offer]}</td>
                        <td className={due ? 'st-cell-gold' : 'st-muted'}>{followUpLabel(prospect)}</td>
                        <td className="st-muted">{formatDateShort(prospect.last_contacted_on, today)}</td>
                        <td>
                          <span className="st-row-actions">
                            <IconButton
                              label={`Edit ${prospect.name}`}
                              size="sm"
                              onClick={() => setEditing(prospect)}
                            >
                              <Pencil size={14} aria-hidden="true" />
                            </IconButton>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Phone: readable cards with the same quick stage control */}
          <ul className="st-prospect-cards st-only-mobile">
            {visible.map((prospect) => {
              const due = isFollowUpDue(prospect, today);
              return (
                <li key={prospect.id} className={`st-card st-prospect-card${due ? ' is-due' : ''}`}>
                  <div className="st-prospect-top">
                    <button
                      type="button"
                      className="st-prospect-name"
                      onClick={() => setEditing(prospect)}
                    >
                      {prospect.name}
                    </button>
                    <span className="st-prospect-score st-mono">{prospect.score}</span>
                  </div>
                  {prospect.segment ? <p className="st-prospect-segment">{prospect.segment}</p> : null}
                  <div className="st-prospect-tags">
                    <Badge tone={priorityTone(prospect.priority)}>{PRIORITY_LABELS[prospect.priority]}</Badge>
                    <Badge tone={stageTone(prospect.stage)}>{STAGE_LABELS[prospect.stage]}</Badge>
                    <Badge tone="neutral">{OFFER_LABELS[prospect.offer]}</Badge>
                  </div>
                  <div className="st-prospect-meta">
                    <span className={due ? 'is-gold' : ''}>Follow-up: {followUpLabel(prospect)}</span>
                    <span>Last contact: {formatDateShort(prospect.last_contacted_on, today)}</span>
                  </div>
                  {prospect.notes ? <p className="st-prospect-notes">{prospect.notes}</p> : null}
                  <div className="st-prospect-actions">
                    <StageSelect
                      prospect={prospect}
                      label={`Stage for ${prospect.name}`}
                      onChange={(stage) => moveStage(prospect, stage)}
                    />
                    <Button variant="ghost" size="sm" onClick={() => setEditing(prospect)}>
                      <Pencil size={14} aria-hidden="true" /> Edit
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <ProspectFormModal open={creating} onClose={() => setCreating(false)} prospect={null} />
      <ProspectFormModal open={editing !== null} onClose={() => setEditing(null)} prospect={editing} />
    </section>
  );
}
