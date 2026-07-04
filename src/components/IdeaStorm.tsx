import { useState, useRef, useEffect } from 'react';
import { gsap } from 'gsap';

export default function IdeaStorm() {
  const [idea, setIdea] = useState('');
  const [result, setResult] = useState<{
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
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (result && resultRef.current) {
      gsap.from(resultRef.current.children, {
        y: 30,
        opacity: 0,
        duration: 0.6,
        ease: 'power3.out',
        stagger: 0.1,
      });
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
      const apiKey = import.meta.env.PUBLIC_GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error('Gemini API key not configured');
      }

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-lite:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [{
                text: `You are a sharp startup analyst. Analyse this startup idea and return ONLY raw JSON — no markdown, no backticks, no explanation.\nIdea: "${idea}"\nReturn exactly: {"name":"2-3 word catchy product name","score":integer 1-10,"verdict":"one punchy verdict line","market":"market size with context","problem":"core pain in 1 sentence","competitors":["c1","c2","c3"],"edge":"unique winning angle","stack":["tech1","tech2","tech3","tech4"],"monetize":"model + price point","risk":"single biggest threat","timeline":"realistic MVP timeline"}`
              }]
            }],
            generationConfig: { temperature: 0.7, maxOutputTokens: 800 }
          })
        }
      );

      let data;
      try {
        data = await res.json();
      } catch (jsonErr) {
        throw new Error(`Failed to parse response: ${res.statusText || res.status}`);
      }

      if (!res.ok) {
        throw new Error(data.error?.message || `API request failed with status ${res.status}`);
      }

      const candidate = data.candidates?.[0];
      if (!candidate) {
        throw new Error('No analysis generated. The content may have been blocked or flagged.');
      }

      const raw = candidate.content?.parts?.[0]?.text;
      if (!raw) {
        throw new Error('Empty response received from the analysis model.');
      }

      const cleaned = raw.replace(/```json|```/g, '').trim();
      const jsonStart = cleaned.indexOf('{');
      const jsonEnd = cleaned.lastIndexOf('}');
      if (jsonStart === -1 || jsonEnd === -1 || jsonEnd < jsonStart) {
        throw new Error('Invalid analysis format received from model.');
      }
      const jsonString = cleaned.slice(jsonStart, jsonEnd + 1);

      let parsed;
      try {
        parsed = JSON.parse(jsonString);
      } catch (parseErr) {
        throw new Error('Failed to parse the analysis result. Please try again.');
      }
      
      setResult(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = () => {
    if (!result) return;
    const text = `${result.name} — ${result.verdict}\nScore: ${result.score}/10\nMarket: ${result.market}\nProblem: ${result.problem}\nEdge: ${result.edge}\nStack: ${result.stack.join(', ')}\nMonetize: ${result.monetize}\nRisk: ${result.risk}\nTimeline: ${result.timeline}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSubmit(e as unknown as React.FormEvent);
    }
  };

  return (
    <section id="ideastorm" className="py-24 md:py-32">
      <div className="container-custom">
        <div className="max-w-3xl mx-auto text-center mb-16">
          <span className="text-xs font-mono text-gold tracking-widest uppercase block mb-3">FREE TOOL · BUILT-IN</span>
          <h2 className="font-display font-semibold text-h1 md:text-[56px] tracking-tight mb-4">
            IdeaStorm.
          </h2>
          <p className="text-fg-muted text-lg text-pretty">
            Validate startup concepts instantly. Input your product thesis. Get a structured analysis of market viability, engineering hurdles, edge strategies, and competitive threats.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="max-w-2xl mx-auto">
          <div className="relative mb-6">
            <textarea
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Describe your startup idea in 1–3 sentences…"
              className="w-full min-h-[110px] bg-transparent border border-border-strong rounded-xl p-6 text-fg placeholder-fg-muted/50 focus:outline-none focus-visible:border-gold focus-visible:ring-2 focus-visible:ring-gold-glow resize-none font-body text-base"
              disabled={loading}
              aria-label="Startup idea input"
            />
            <div className="absolute bottom-4 right-4 flex items-center gap-3 text-xs font-mono text-fg-muted/60">
              <kbd className="px-2 py-1 bg-border rounded">⌘</kbd>
              <span>+ Enter to analyse</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={!idea.trim() || loading}
            className={`magnetic w-full px-8 py-4 rounded-full font-medium text-base transition-all duration-200 ${
              loading
                ? 'bg-primary/50 text-on-primary/50 cursor-wait'
                : idea.trim()
                ? 'bg-primary text-on-primary hover:bg-primary/95 border border-transparent hover:border-gold hover:shadow-[0_0_20px_rgba(212,168,71,0.25)]'
                : 'bg-border-strong text-fg-muted cursor-not-allowed'
            }`}
            aria-busy={loading}
          >
            {loading ? 'Analysing…' : 'Validate →'}
          </button>

          {error && (
            <p className="mt-4 text-center text-error text-sm" role="alert">{error}</p>
          )}
        </form>

        {result && (
          <div ref={resultRef} className="mt-16 max-w-3xl mx-auto" role="region" aria-live="polite">
            <div className="rounded-2xl border border-border bg-bg-elevated p-8 md:p-10 space-y-8">
               <div className="flex flex-col items-center text-center gap-4">
                <h3 className="font-display font-semibold text-2xl md:text-3xl text-gold">{result.name}</h3>
                <p className="text-fg-muted italic max-w-xl text-pretty">{result.verdict}</p>
                <div
                  className="relative w-[70px] h-[70px] rounded-full border-3 flex items-center justify-center"
                  style={{ borderColor: getScoreColor(result.score) }}
                >
                  <span className="font-display font-semibold text-2xl md:text-3xl text-fg">
                    {result.score}/10
                  </span>
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-4 md:gap-6" data-animate-group>
                <div className="p-4 rounded-xl border border-border bg-bg p-4" data-animate="fadeup">
                  <p className="text-xs font-mono text-gold uppercase tracking-wider mb-1">Market</p>
                  <p className="text-fg-muted text-sm">{result.market}</p>
                </div>
                <div className="p-4 rounded-xl border border-border bg-bg p-4" data-animate="fadeup">
                  <p className="text-xs font-mono text-gold uppercase tracking-wider mb-1">Core Problem</p>
                  <p className="text-fg-muted text-sm">{result.problem}</p>
                </div>
                <div className="p-4 rounded-xl border border-border bg-bg p-4" data-animate="fadeup">
                  <p className="text-xs font-mono text-gold uppercase tracking-wider mb-1">Your Edge</p>
                  <p className="text-fg-muted text-sm">{result.edge}</p>
                </div>
                <div className="p-4 rounded-xl border border-border bg-bg p-4" data-animate="fadeup">
                  <p className="text-xs font-mono text-gold uppercase tracking-wider mb-1">Biggest Risk</p>
                  <p className="text-fg-muted text-sm">{result.risk}</p>
                </div>
                <div className="p-4 rounded-xl border border-border bg-bg p-4" data-animate="fadeup">
                  <p className="text-xs font-mono text-gold uppercase tracking-wider mb-1">Monetize</p>
                  <p className="text-fg-muted text-sm">{result.monetize}</p>
                </div>
                <div className="p-4 rounded-xl border border-border bg-bg p-4" data-animate="fadeup">
                  <p className="text-xs font-mono text-gold uppercase tracking-wider mb-1">MVP Timeline</p>
                  <p className="text-fg-muted text-sm">{result.timeline}</p>
                </div>
              </div>

              <div className="space-y-6 pt-4 border-t border-border">
                <div>
                  <p className="text-xs font-mono text-error uppercase tracking-wider mb-3">Competitors</p>
                  <div className="flex flex-wrap gap-2">
                    {result.competitors.map((c, i) => (
                      <span
                        key={i}
                        className="px-3 py-1.5 rounded-full text-xs font-mono bg-error/15 text-error border border-error/30"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-xs font-mono text-gold uppercase tracking-wider mb-3">Build Stack</p>
                  <div className="flex flex-wrap gap-2">
                    {result.stack.map((s, i) => (
                      <span
                        key={i}
                        className="px-3 py-1.5 rounded-full text-xs font-mono bg-gold/15 text-gold border border-gold/30"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-6 border-t border-border">
                <a
                  href={`mailto:hello@aayamsoni.dev?subject=IdeaStorm: ${encodeURIComponent(result.name)}&body=I'd love to discuss building ${encodeURIComponent(result.name)} (score: ${result.score}/10). Idea: ${encodeURIComponent(idea)}`}
                  className="magnetic w-full sm:w-auto px-6 py-3 bg-primary text-on-primary font-medium rounded-full border border-transparent hover:border-gold hover:shadow-[0_0_15px_rgba(212,168,71,0.3)] transition-all duration-200 text-center"
                >
                  Want me to build this? Let's talk →
                </a>
                <button
                  onClick={handleCopy}
                  className={`magnetic w-full sm:w-auto px-6 py-3 border font-medium rounded-full transition-all duration-200 text-center ${
                    copied
                      ? 'bg-success text-on-primary border-success'
                      : 'bg-bg-elevated border-border text-fg hover:border-gold hover:text-gold'
                  }`}
                  aria-pressed={copied}
                >
                  {copied ? 'Copied ✓' : 'Share result'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
