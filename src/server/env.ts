// Runtime environment access. Works both with Vercel runtime env (process.env)
// and Astro/Vite's dev .env loading (import.meta.env).

function readViteEnv(name: string): string | undefined {
  try {
    const meta = import.meta as unknown as { env?: Record<string, unknown> };
    const value = meta.env?.[name];
    return typeof value === 'string' ? value : undefined;
  } catch {
    return undefined;
  }
}

export function readEnv(name: string): string | undefined {
  const fromProcess =
    typeof process !== 'undefined' && process.env ? process.env[name] : undefined;
  const raw = fromProcess && fromProcess.trim() ? fromProcess : readViteEnv(name);
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  serviceKey: string;
}

export function getMissingSupabaseEnv(): string[] {
  const missing: string[] = [];
  if (!readEnv('SUPABASE_URL')) missing.push('SUPABASE_URL');
  if (!readEnv('SUPABASE_ANON_KEY')) missing.push('SUPABASE_ANON_KEY');
  if (!readEnv('SUPABASE_SERVICE_ROLE_KEY')) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  return missing;
}

export function getSupabaseConfig(): SupabaseConfig | null {
  const url = readEnv('SUPABASE_URL');
  const anonKey = readEnv('SUPABASE_ANON_KEY');
  const serviceKey = readEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey) return null;
  return { url, anonKey, serviceKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function getVapidConfig(): VapidConfig | null {
  const publicKey = readEnv('VAPID_PUBLIC_KEY');
  const privateKey = readEnv('VAPID_PRIVATE_KEY');
  if (!publicKey || !privateKey) return null;
  return {
    publicKey,
    privateKey,
    subject: readEnv('VAPID_SUBJECT') ?? 'mailto:aayamsoni@gmail.com',
  };
}

export function getCronSecret(): string | null {
  return readEnv('CRON_SECRET') ?? null;
}

export function getAppOrigin(request: Request): string {
  const configured = readEnv('APP_ORIGIN');
  if (configured) return configured.replace(/\/+$/, '');
  return new URL(request.url).origin;
}
