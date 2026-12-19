import { useState, useRef, useEffect } from 'react';
import { toast } from 'sonner';

interface IdeaResult {
  name: string;
  score: number;
  verdict: string;
  market: string;
  problem: string;
  competitors: string[];
  edge: string;
  stack: string[];
  monetize: string;
  risk: string;
  timeline: string;
}

export default function IdeaStorm() {
  const [idea, setIdea] = useState('');
  const [result, setResult] = useState<IdeaResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (result && resultRef.current) {
      resultRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [result]);

  const getScoreColor = (score: number) => {
    if (score >= 8) return '#4ade80';
    if (score >= 6) return '#d4a847';
    if (score >= 4) return '#fb923c';
    return '#f87171';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idea.trim() || loading) return;

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch('/api/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idea }),
      });

      let data;
      try {
        data = await res.json();
      } catch {
        throw new Error(`Failed to parse response: ${res.statusText || res.status}`);
      }

      if (!res.ok || !data.success || !data.result) {
        throw new Error(data.error?.message || `API request failed with status ${res.status}`);
      }

      setResult(data.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = () => {
    if (!result) return;
    const text = `${result.name} — ${result.verdict}\nScore: ${result.score}/10\nMarket: ${result.market}\nProblem: ${result.problem}\nEdge: ${result.edge}\nStack: ${result.stack.join(', ')}\nMonetize: ${result.monetize}\nRisk: ${result.risk}\nTimeline: ${result.timeline}`;
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      toast.success('IdeaStorm result copied');
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSubmit(e as unknown as React.FormEvent);
    }
  };

  return (
    <section id="ideastorm" className="border-b border-border py-20 sm:py-24 lg:py-28">
      <div className="container-page">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          <div className="lg:col-span-4">
            <p className="font-mono text-xs uppercase tracking-[0.08em] text-gold mb-3">
              Free AI Tool
            </p>
            <h2
              className="font-display font-semibold tracking-[-0.03em] leading-[1.1] text-fg"
              style={{ fontSize: 'clamp(1.75rem, 3.5vw, 2.75rem)' }}
            >
              IdeaStorm.
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-fg-muted">
              A live example of a small AI workflow built right into this site. Drop in a product idea and get a structured breakdown of market, risks, stack, and MVP timeline.
            </p>
          </div>

          <div className="lg:col-span-8">
            <form onSubmit={handleSubmit} className="rounded-xl border border-border bg-surface p-5 sm:p-6">
              <label htmlFor="ideastorm-input" className="sr-only">
                Describe your product idea
              </label>
              <textarea
                id="ideastorm-input"
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Describe a software or startup idea in 1–3 sentences…"
                rows={4}
                className="w-full rounded-md border border-border-strong bg-bg px-4 py-3 text-[15px] text-fg placeholder:text-fg-subtle focus:border-gold focus:outline-none resize-none"
                disabled={loading}
              />

              <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <p className="font-mono text-[11px] text-fg-subtle">
                  Press Ctrl/⌘ + Enter to run
                </p>
                <button
                  type="submit"
                  disabled={!idea.trim() || loading}
                  className={`inline-flex items-center justify-center rounded-md px-5 py-2.5 font-mono text-xs font-medium transition-colors ${
                    loading
                      ? 'bg-border text-fg-muted cursor-wait'
                      : idea.trim()
                      ? 'bg-fg text-bg hover:bg-gold hover:text-bg'
                      : 'bg-border text-fg-subtle cursor-not-allowed'
                  }`}
                  aria-busy={loading}
                >
                  {loading ? 'Analysing…' : 'Validate idea →'}
                </button>
              </div>

              {error && (
                <p className="mt-4 rounded-md border border-error/30 bg-error/10 px-3 py-2 font-mono text-xs text-error" role="alert">
                  {error}
                </p>
              )}
            </form>

            {result && (
              <div
                ref={resultRef}
                className="mt-6 rounded-xl border border-border bg-surface p-6 sm:p-7 space-y-6"
                role="region"
                aria-live="polite"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-border pb-5">
                  <div>
                    <h3 className="font-display text-2xl font-semibold text-fg">
                      {result.name}
                    </h3>
                    <p className="mt-1 text-sm text-fg-muted">{result.verdict}</p>
                  </div>
                  <div
                    className="inline-flex shrink-0 items-center justify-center rounded-md border px-3 py-1.5 font-mono text-sm font-medium text-fg"
                    style={{ borderColor: getScoreColor(result.score) }}
                  >
                    {result.score}/10
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {[
                    ['Market', result.market],
                    ['Core Problem', result.problem],
                    ['Your Edge', result.edge],
                    ['Biggest Risk', result.risk],
                    ['Monetize', result.monetize],
                    ['MVP Timeline', result.timeline],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg border border-border bg-bg p-4">
                      <p className="font-mono text-[11px] uppercase tracking-[0.07em] text-gold mb-1.5">
                        {label}
                      </p>
                      <p className="text-sm leading-relaxed text-fg-muted">{value}</p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-[0.07em] text-fg-subtle mb-2">
                      Competitors
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {result.competitors.map((c, i) => (
                        <span
                          key={i}
                          className="rounded border border-border bg-bg px-2.5 py-1 font-mono text-[11px] text-fg-muted"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-[0.07em] text-fg-subtle mb-2">
                      Suggested Stack
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {result.stack.map((s, i) => (
                        <span
                          key={i}
                          className="rounded border border-gold-border bg-gold-dim px-2.5 py-1 font-mono text-[11px] text-fg"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t border-border">
                  <a
                    href={`mailto:aayamsss@gmail.com?subject=${encodeURIComponent(`IdeaStorm: ${result.name}`)}&body=${encodeURIComponent(`I'd like to discuss building ${result.name} (${result.score}/10). Idea: ${idea}`)}`}
                    className="inline-flex items-center justify-center rounded-md bg-fg px-4 py-2.5 font-mono text-xs font-medium text-bg hover:bg-gold hover:text-bg transition-colors"
                  >
                    Discuss building this →
                  </a>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center justify-center rounded-md border border-border-strong bg-bg px-4 py-2.5 font-mono text-xs font-medium text-fg hover:border-gold hover:text-gold transition-colors"
                    aria-pressed={copied}
                  >
                    {copied ? 'Copied' : 'Copy result'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
