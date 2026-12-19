import type { APIRoute } from 'astro';

export const prerender = false;

const MODELS = [
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'qwen/qwen3.8-27b:free',
  'inclusionai/ling-3.0-flash-vl:free',
  'nex-agi/nex-n2.5-mini:free',
  'z-ai/glm-5.2:free'
];

interface IdeaAnalysis {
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

function parseAndSanitizeJson(rawText: string): IdeaAnalysis | null {
  if (!rawText || typeof rawText !== 'string') return null;

  // Clean out thinking tags and codeblocks
  let cleaned = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  cleaned = cleaned.replace(/```json|```/gi, '').trim();

  const start = cleaned.indexOf('{');
  if (start === -1) return null;

  const jsonCandidate = cleaned.slice(start);

  // 1. Try standard JSON parse up to last closing brace
  try {
    const end = jsonCandidate.lastIndexOf('}');
    if (end > 0) {
      const parsed = JSON.parse(jsonCandidate.slice(0, end + 1));
      if (parsed && typeof parsed === 'object') {
        return sanitizeSchema(parsed);
      }
    }
  } catch (e) {}

  // 2. Auto-repair truncated JSON strings
  try {
    let repaired = jsonCandidate;
    const quoteMatches = (repaired.match(/"/g) || []).length;
    if (quoteMatches % 2 !== 0) repaired += '"';

    const openBrackets = (repaired.match(/\[/g) || []).length - (repaired.match(/\]/g) || []).length;
    for (let i = 0; i < openBrackets; i++) repaired += ']';

    const openBraces = (repaired.match(/\{/g) || []).length - (repaired.match(/\}/g) || []).length;
    for (let i = 0; i < openBraces; i++) repaired += '}';

    const parsed = JSON.parse(repaired);
    if (parsed && typeof parsed === 'object') {
      return sanitizeSchema(parsed);
    }
  } catch (e) {}

  return null;
}

function sanitizeSchema(obj: Record<string, any>): IdeaAnalysis {
  const rawScore = Number(obj.score);
  const score = !isNaN(rawScore) && rawScore >= 1 && rawScore <= 10 ? Math.round(rawScore) : 7;

  return {
    name: String(obj.name || 'Startup Concept').trim(),
    score,
    verdict: String(obj.verdict || 'High potential concept addressing a key market need.').trim(),
    market: String(obj.market || 'Growing global addressable market.').trim(),
    problem: String(obj.problem || 'Solves key consumer friction and inefficiency.').trim(),
    competitors: Array.isArray(obj.competitors) && obj.competitors.length > 0
      ? obj.competitors.map((c) => String(c).trim())
      : ['Competitor A', 'Competitor B', 'Competitor C'],
    edge: String(obj.edge || 'Unique full-stack execution strategy.').trim(),
    stack: Array.isArray(obj.stack) && obj.stack.length > 0
      ? obj.stack.map((s) => String(s).trim())
      : ['React Native', 'Node.js', 'PostgreSQL', 'Stripe'],
    monetize: String(obj.monetize || 'Subscription and marketplace commission model.').trim(),
    risk: String(obj.risk || 'Operational complexity and customer acquisition costs.').trim(),
    timeline: String(obj.timeline || '3–4 months for initial city MVP.').trim()
  };
}

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const { idea } = body;

    if (!idea || typeof idea !== 'string' || !idea.trim()) {
      return new Response(
        JSON.stringify({ error: { message: 'Idea is required and must be a valid string.' } }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const apiKey = process.env.OPENROUTER_API_KEY || import.meta.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: { message: 'OpenRouter API key is not configured on the server.' } }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    let lastError: string | null = null;
    let lastStatus = 500;

    for (const model of MODELS) {
      try {
        const openRouterResponse = await fetch(
          'https://openrouter.ai/api/v1/chat/completions',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${apiKey}`,
              'HTTP-Referer': 'https://aayamsoni.vercel.app',
              'X-Title': 'IdeaStorm'
            },
            body: JSON.stringify({
              model,
              messages: [{
                role: 'user',
                content: `You are a sharp startup analyst. Analyse this startup idea and return ONLY raw JSON matching this schema:
{"name":"2-3 word catchy product name","score":8,"verdict":"one punchy verdict line","market":"market size with context","problem":"core pain in 1 sentence","competitors":["c1","c2","c3"],"edge":"unique winning angle","stack":["tech1","tech2","tech3","tech4"],"monetize":"model + price point","risk":"single biggest threat","timeline":"realistic MVP timeline"}

Idea: "${idea.trim()}"`
              }],
              temperature: 0.5,
              max_tokens: 2500
            })
          }
        );

        const data = await openRouterResponse.json();

        if (openRouterResponse.ok && data.choices?.[0]?.message) {
          const msgObj = data.choices[0].message;
          let combinedText = '';

          if (typeof msgObj.content === 'string') combinedText += msgObj.content + '\n';
          else if (Array.isArray(msgObj.content)) {
            combinedText += msgObj.content.map((p: any) => p.text || p.content || '').join('') + '\n';
          }

          if (typeof msgObj.reasoning === 'string') combinedText += msgObj.reasoning + '\n';

          if (Array.isArray(msgObj.reasoning_details)) {
            combinedText += msgObj.reasoning_details.map((p: any) => p.text || '').join('') + '\n';
          }

          const parsedResult = parseAndSanitizeJson(combinedText);
          if (parsedResult) {
            return new Response(
              JSON.stringify({ success: true, result: parsedResult }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
        }

        lastStatus = openRouterResponse.status;
        lastError = data.error?.message || `Model ${model} returned unparseable output.`;
      } catch (fetchErr) {
        lastError = fetchErr instanceof Error ? fetchErr.message : `Failed calling model ${model}`;
      }
    }

    return new Response(
      JSON.stringify({ error: { message: lastError || 'All AI model providers failed to respond. Please try again in a few moments.' } }),
      { status: lastStatus, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: { message: error instanceof Error ? error.message : 'Internal Server Error' } }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
