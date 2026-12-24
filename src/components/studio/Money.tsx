// Money tab: targets with collected amounts, deadlines and a quick way to log
// incoming money straight from the card.

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Coins, Pencil, Plus, Wallet } from 'lucide-react';
import {
  deadlineTone,
  daysLabel,
  formatDateShort,
  formatMoney,
} from '../../lib/studio/format';
import type { MoneyTarget } from '../../lib/studio/types';
import { useStudio } from './context';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  ProgressBar,
  Textarea,
  emptyToNull,
} from './ui';

function percentOf(target: Pick<MoneyTarget, 'collected_amount' | 'target_amount'>): number {
  if (!(target.target_amount > 0)) return target.collected_amount > 0 ? 100 : 0;
  return Math.min(100, Math.max(0, (target.collected_amount / target.target_amount) * 100));
}

function MoneyFormModal({
  open,
  onClose,
  target,
}: {
  open: boolean;
  onClose: () => void;
  target: MoneyTarget | null;
}) {
  const { mutate } = useStudio();
  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [collected, setCollected] = useState('');
  const [deadline, setDeadline] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(target?.name ?? '');
    setTargetAmount(String(target?.target_amount ?? ''));
    setCollected(String(target?.collected_amount ?? 0));
    setDeadline(target?.deadline ?? '');
    setNote(target?.note ?? '');
    setSaving(false);
  }, [open, target]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const target_amount = Number(targetAmount);
    const collected_amount = Number(collected || 0);
    if (!name.trim() || !Number.isFinite(target_amount) || target_amount < 0 || saving) return;
    if (!Number.isFinite(collected_amount) || collected_amount < 0) return;
    setSaving(true);
    const body = {
      name: name.trim(),
      target_amount,
      collected_amount,
      deadline: emptyToNull(deadline),
      note,
    };
    const result = target
      ? await mutate(`/money/${target.id}`, { method: 'PATCH', body })
      : await mutate('/money', { method: 'POST', body });
    setSaving(false);
    if (result) onClose();
  }

  async function remove() {
    if (!target) return;
    if (!window.confirm(`Delete money target “${target.name}”? This cannot be undone.`)) return;
    setSaving(true);
    const result = await mutate(`/money/${target.id}`, { method: 'DELETE' });
    setSaving(false);
    if (result) onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={target ? 'Edit money target' : 'New money target'}
      footer={
        <>
          {target ? (
            <Button variant="danger" onClick={remove} disabled={saving}>
              Delete target
            </Button>
          ) : (
            <Button onClick={onClose} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button
            variant="primary"
            type="submit"
            form="st-money-form"
            disabled={saving || !name.trim() || targetAmount === ''}
          >
            {saving ? 'Saving…' : target ? 'Save target' : 'Add target'}
          </Button>
        </>
      }
    >
      <form id="st-money-form" className="st-form" onSubmit={submit}>
        <Field label="Target name">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. First ₹1,00,000 collected"
            maxLength={200}
            required
            autoFocus
          />
        </Field>
        <div className="st-form-row">
          <Field label="Target amount (₹)">
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={targetAmount}
              onChange={(e) => setTargetAmount(e.target.value)}
              placeholder="100000"
              required
            />
          </Field>
          <Field label="Collected so far (₹)">
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={collected}
              onChange={(e) => setCollected(e.target.value)}
              placeholder="0"
            />
          </Field>
        </div>
        <Field label="Deadline" hint="Optional — reminders go out 7 days out and 1 day out.">
          <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </Field>
        <Field label="Note">
          <Textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Where this money comes from, who owes what…"
            maxLength={2000}
          />
        </Field>
      </form>
    </Modal>
  );
}

function LogCollectionForm({ target }: { target: MoneyTarget }) {
  const { mutate, toast } = useStudio();
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const delta = Number(amount);
    if (!Number.isFinite(delta) || delta === 0 || saving) return;
    setSaving(true);
    const next = Math.max(0, Number(target.collected_amount) + delta);
    const result = await mutate(`/money/${target.id}`, {
      method: 'PATCH',
      body: { collected_amount: next },
    });
    setSaving(false);
    if (result) {
      setAmount('');
      toast(delta > 0 ? `Logged ${formatMoney(delta)}` : 'Collection updated', 'success');
    }
  }

  return (
    <form className="st-log-form" onSubmit={submit}>
      <label className="st-sr-only" htmlFor={`log-${target.id}`}>
        Add amount collected for {target.name}
      </label>
      <Input
        id={`log-${target.id}`}
        type="number"
        inputMode="decimal"
        step="any"
        placeholder="+ amount collected"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />
      <Button type="submit" variant="subtle" size="sm" disabled={!amount.trim() || saving}>
        <Coins size={14} aria-hidden="true" /> Log
      </Button>
    </form>
  );
}

export function MoneyTab() {
  const { data } = useStudio();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<MoneyTarget | null>(null);
  const today = data.today;

  const totals = useMemo(
    () => ({
      target: data.money.reduce((sum, m) => sum + m.target_amount, 0),
      collected: data.money.reduce((sum, m) => sum + m.collected_amount, 0),
    }),
    [data.money],
  );
  const overall = totals.target > 0 ? Math.min(100, (totals.collected / totals.target) * 100) : 0;

  const sorted = useMemo(
    () =>
      [...data.money].sort((a, b) => {
        const ad = a.deadline ?? '9999-12-31';
        const bd = b.deadline ?? '9999-12-31';
        return ad.localeCompare(bd) || a.created_at.localeCompare(b.created_at);
      }),
    [data.money],
  );

  return (
    <section className="st-tab st-fade" aria-labelledby="st-money-title">
      <header className="st-page-head">
        <div>
          <p className="st-eyebrow">Revenue targets</p>
          <h1 id="st-money-title" className="st-h1">
            Money
          </h1>
        </div>
        <Button variant="primary" onClick={() => setCreating(true)}>
          <Plus size={16} aria-hidden="true" /> New target
        </Button>
      </header>

      {data.money.length > 0 ? (
        <div className="st-card st-money-summary">
          <div className="st-money-summary-main">
            <span className="st-eyebrow">Collected across targets</span>
            <span className="st-money-big">{formatMoney(totals.collected)}</span>
            <span className="st-muted">
              of {formatMoney(totals.target)} · {Math.round(overall)}%
            </span>
          </div>
          <ProgressBar value={overall} label="Overall money progress" />
        </div>
      ) : null}

      {sorted.length === 0 ? (
        <div className="st-card">
          <EmptyState
            title="No money targets yet."
            hint="Add what you're aiming to collect and by when. Targets due within 7 days trigger a push reminder."
            action={
              <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
                <Plus size={14} aria-hidden="true" /> Add a target
              </Button>
            }
          />
        </div>
      ) : (
        <div className="st-money-grid">
          {sorted.map((target) => {
            const pct = percentOf(target);
            const remaining = Math.max(0, target.target_amount - target.collected_amount);
            const tone = deadlineTone(target.deadline, today);
            const complete = target.target_amount > 0 && target.collected_amount >= target.target_amount;
            return (
              <article key={target.id} className={`st-card st-money-card${complete ? ' is-complete' : ''}`}>
                <div className="st-money-head">
                  <div className="st-money-head-main">
                    <span className="st-goal-icon" aria-hidden="true">
                      <Wallet size={16} />
                    </span>
                    <div>
                      <h2 className="st-money-name">{target.name}</h2>
                      <div className="st-goal-meta">
                        {target.deadline ? (
                          <span
                            className={`st-meta${tone === 'past' ? ' is-red' : tone === 'soon' ? ' is-gold' : ''}`}
                          >
                            {formatDateShort(target.deadline, today)} · {daysLabel(target.deadline, today)}
                          </span>
                        ) : (
                          <span className="st-muted">No deadline</span>
                        )}
                        {complete ? <Badge tone="green">Complete</Badge> : null}
                      </div>
                    </div>
                  </div>
                  <IconButton label={`Edit money target ${target.name}`} size="sm" onClick={() => setEditing(target)}>
                    <Pencil size={14} aria-hidden="true" />
                  </IconButton>
                </div>

                <div className="st-money-figures">
                  <div>
                    <span className="st-money-fig-label">Collected</span>
                    <span className="st-money-fig-value">{formatMoney(target.collected_amount)}</span>
                  </div>
                  <div>
                    <span className="st-money-fig-label">Target</span>
                    <span className="st-money-fig-value">{formatMoney(target.target_amount)}</span>
                  </div>
                  <div>
                    <span className="st-money-fig-label">Left</span>
                    <span className="st-money-fig-value">{formatMoney(remaining)}</span>
                  </div>
                  <div>
                    <span className="st-money-fig-label">Progress</span>
                    <span className="st-money-fig-value is-gold">{Math.round(pct)}%</span>
                  </div>
                </div>
                <ProgressBar value={pct} label={`${target.name} progress`} />

                {target.note ? <p className="st-money-note">{target.note}</p> : null}

                <LogCollectionForm target={target} />
              </article>
            );
          })}
        </div>
      )}

      <MoneyFormModal open={creating} onClose={() => setCreating(false)} target={null} />
      <MoneyFormModal open={editing !== null} onClose={() => setEditing(null)} target={editing} />
    </section>
  );
}
