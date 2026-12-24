// Small HTTP helpers shared by the studio, agent, and cron endpoints.

import { ZodError } from 'zod';

export const NO_STORE = 'private, no-store, max-age=0';
const MAX_BODY_BYTES = 512 * 1024;

export class HttpError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function jsonResponse(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': NO_STORE,
      'x-content-type-options': 'nosniff',
      ...(extraHeaders ?? {}),
    },
  });
}

export function errorResponse(status: number, code: string, message: string, details?: unknown): Response {
  return jsonResponse({ error: { code, message, ...(details !== undefined ? { details } : {}) } }, status);
}

export function toErrorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return errorResponse(error.status, error.code, error.message, error.details);
  }
  if (error instanceof ZodError) {
    const issues = error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    return errorResponse(400, 'validation_error', issues[0]?.message ?? 'Invalid request body.', issues);
  }
  console.error('[studio] unhandled error:', error instanceof Error ? error.message : error);
  return errorResponse(500, 'internal_error', 'Something went wrong on the server.');
}

/**
 * Read and parse a JSON request body with a hard size cap.
 * Empty bodies are treated as {} so endpoints with all-optional fields stay ergonomic.
 */
export async function readJsonBody(request: Request, maxBytes = MAX_BODY_BYTES): Promise<unknown> {
  const lengthHeader = request.headers.get('content-length');
  if (lengthHeader && Number(lengthHeader) > maxBytes) {
    throw new HttpError(413, 'payload_too_large', 'Request body is too large.');
  }
  const text = await request.text();
  if (text.length > maxBytes) {
    throw new HttpError(413, 'payload_too_large', 'Request body is too large.');
  }
  if (!text.trim()) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new HttpError(400, 'invalid_json', 'Request body must be valid JSON.');
  }
}

export function redirectResponse(location: string, status: 302 | 303 = 302): Response {
  return new Response(null, {
    status,
    headers: {
      location,
      'cache-control': NO_STORE,
      'x-content-type-options': 'nosniff',
    },
  });
}

/** Append Set-Cookie / cache headers produced by @supabase/ssr onto a finished response. */
export function applyHeaderBag(
  response: Response,
  cookies: string[],
  headers: Map<string, string>,
): Response {
  if (cookies.length === 0 && headers.size === 0) return response;
  const merged = new Headers(response.headers);
  headers.forEach((value, key) => {
    if (key.toLowerCase() !== 'set-cookie') merged.set(key, value);
  });
  for (const cookie of cookies) merged.append('set-cookie', cookie);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: merged,
  });
}
