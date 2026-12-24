// Small shared UI primitives for the studio app.

import {
  useEffect,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';

/* --------------------------------- Button -------------------------------- */

type ButtonVariant = 'primary' | 'ghost' | 'subtle' | 'danger' | 'gold-ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
}

export function Button({
  variant = 'ghost',
  size = 'md',
  block = false,
  className = '',
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`st-btn st-btn-${variant} st-btn-${size}${block ? ' st-btn-block' : ''} ${className}`.trim()}
      {...rest}
    />
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

export function IconButton({ label, variant = 'ghost', size = 'md', className = '', children, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`st-btn st-btn-${variant} st-btn-${size} st-btn-icon ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}

/* --------------------------------- Badge --------------------------------- */

export type BadgeTone = 'neutral' | 'gold' | 'green' | 'red' | 'blue' | 'muted';

export function Badge({ tone = 'neutral', children, className = '' }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return <span className={`st-badge st-badge-${tone} ${className}`.trim()}>{children}</span>;
}

/* -------------------------------- Progress ------------------------------- */

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      className="st-progress"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label ?? 'Progress'}
    >
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

/* --------------------------------- Fields -------------------------------- */

export function Field({ label, hint, children, className = '' }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`st-field ${className}`.trim()}>
      <span className="st-label">{label}</span>
      {children}
      {hint ? <span className="st-hint">{hint}</span> : null}
    </label>
  );
}

export function Input({ className = '', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`st-input ${className}`.trim()} {...rest} />;
}

export function Textarea({ className = '', rows = 3, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`st-textarea ${className}`.trim()} rows={rows} {...rest} />;
}

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`st-select ${className}`.trim()} {...rest}>
      {children}
    </select>
  );
}

/** Turn '' from an empty date/time input into null for the API. */
export function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/* -------------------------------- Segmented ------------------------------ */

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="st-segmented" role="tablist" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={option.value === value}
          className={`st-segment${option.value === value ? ' is-active' : ''}`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count !== undefined ? <span className="st-segment-count">{option.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/* ---------------------------------- Tick --------------------------------- */

export function Tick({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`st-tick${checked ? ' is-checked' : ''}`}
      onClick={(event) => {
        event.stopPropagation();
        onChange();
      }}
    >
      {checked ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : null}
    </button>
  );
}

/* ---------------------------------- Modal -------------------------------- */

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="st-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={`st-modal${wide ? ' st-modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="st-modal-head">
          <div>
            <h2 className="st-modal-title">{title}</h2>
            {description ? <p className="st-modal-desc">{description}</p> : null}
          </div>
          <IconButton label="Close dialog" size="sm" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </IconButton>
        </div>
        <div className="st-modal-body">{children}</div>
        {footer ? <div className="st-modal-foot">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

/* --------------------------------- Empty --------------------------------- */

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="st-empty">
      <p className="st-empty-title">{title}</p>
      {hint ? <p className="st-empty-hint">{hint}</p> : null}
      {action ? <div className="st-empty-action">{action}</div> : null}
    </div>
  );
}

/* ------------------------------- Skeletons ------------------------------- */

export function Skeleton({ height = 16, width = '100%', radius = 8 }: { height?: number | string; width?: number | string; radius?: number }) {
  return <span className="st-skel" style={{ height, width, borderRadius: radius }} aria-hidden="true" />;
}

/* --------------------------------- Copy ---------------------------------- */

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}
