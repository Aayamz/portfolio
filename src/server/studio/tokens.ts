// Agent bearer tokens. Plaintext tokens are shown once at creation/rotation and
// only their SHA-256 hash plus a short display prefix are stored.

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const AGENT_TOKEN_PREFIX = 'sta_';

export interface GeneratedAgentToken {
  token: string;
  hash: string;
  prefix: string;
}

export function hashAgentToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function generateAgentToken(): GeneratedAgentToken {
  const token = `${AGENT_TOKEN_PREFIX}${randomBytes(24).toString('base64url')}`;
  return { token, hash: hashAgentToken(token), prefix: token.slice(0, 12) };
}

export function readBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return null;
  const token = match[1].trim();
  return token.startsWith(AGENT_TOKEN_PREFIX) && token.length > AGENT_TOKEN_PREFIX.length + 8 ? token : null;
}

/** Constant-time comparison for short shared secrets (cron secret). */
export function safeEqualText(a: string, b: string): boolean {
  const ah = createHash('sha256').update(a, 'utf8').digest();
  const bh = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(ah, bh) && a.length === b.length;
}
