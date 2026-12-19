import { Toaster, toast } from 'sonner';
import { Copy, ArrowUpRight } from 'lucide-react';

const EMAIL = 'aayamsss@gmail.com';
const PHONE_DISPLAY = '+91 7000161770';
const WA_URL = 'https://wa.me/917000161770';

export default function ContactBar() {
  const copyValue = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`, {
        description: value,
      });
    } catch {
      toast.error(`Could not copy ${label.toLowerCase()}`);
    }
  };

  return (
    <>
      <Toaster
        position="bottom-right"
        toastOptions={{
          style: {
            background: '#121214',
            color: '#f4f3ef',
            border: '1px solid #3a3a40',
            fontFamily: '"Geist Mono", ui-monospace, monospace',
            fontSize: '12px',
          },
        }}
      />

      <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border-strong bg-surface px-4 py-3.5 hover:border-gold transition-colors">
          <a
            href={WA_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-w-0 flex-1"
          >
            <span className="block font-mono text-[11px] uppercase tracking-[0.07em] text-fg-subtle">
              WhatsApp
            </span>
            <span className="mt-0.5 flex items-center gap-1.5 font-mono text-sm font-medium text-fg">
              <span>{PHONE_DISPLAY}</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-gold shrink-0" />
            </span>
          </a>
          <button
            type="button"
            onClick={() => copyValue(PHONE_DISPLAY, 'Phone number')}
            className="rounded-md border border-border bg-bg p-2 text-fg-muted hover:border-gold hover:text-gold transition-colors"
            aria-label="Copy WhatsApp number"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border border-border-strong bg-surface px-4 py-3.5 hover:border-gold transition-colors">
          <a
            href={`mailto:${EMAIL}`}
            className="min-w-0 flex-1"
          >
            <span className="block font-mono text-[11px] uppercase tracking-[0.07em] text-fg-subtle">
              Email
            </span>
            <span className="mt-0.5 flex items-center gap-1.5 font-mono text-sm font-medium text-fg truncate">
              <span className="truncate">{EMAIL}</span>
            </span>
          </a>
          <button
            type="button"
            onClick={() => copyValue(EMAIL, 'Email')}
            className="rounded-md border border-border bg-bg p-2 text-fg-muted hover:border-gold hover:text-gold transition-colors shrink-0"
            aria-label="Copy email address"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </>
  );
}
