import type { APIRoute } from 'astro';

export const prerender = false;

const MODELS = [
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'qwen/qwen3.8-27b:free',
  'z-ai/glm-5.2:free'
];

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
              'HTTP-Referer': 'https://aayamsoni.dev',
              'X-Title': 'IdeaStorm'
            },
            body: JSON.stringify({
              model,
              messages: [{
                role: 'user',
                content: `You are a sharp startup analyst. Analyse this startup idea and return ONLY raw JSON — no markdown, no backticks, no explanation.\nIdea: "${idea.trim()}"\nReturn exactly: {"name":"2-3 word catchy product name","score":8,"verdict":"one punchy verdict line","market":"market size with context","problem":"core pain in 1 sentence","competitors":["c1","c2","c3"],"edge":"unique winning angle","stack":["tech1","tech2","tech3","tech4"],"monetize":"model + price point","risk":"single biggest threat","timeline":"realistic MVP timeline"}`
              }],
              temperature: 0.7,
              max_tokens: 800
            })
          }
        );

        const data = await openRouterResponse.json();

        if (openRouterResponse.ok && data.choices?.[0]?.message) {
          return new Response(JSON.stringify(data), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        }

        lastStatus = openRouterResponse.status;
        lastError = data.error?.message || `Model ${model} returned status ${openRouterResponse.status}`;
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
