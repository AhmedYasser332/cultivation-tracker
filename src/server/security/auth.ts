import { NextResponse } from 'next/server';
import { getEnv, isHttpsOrigin, isLoopbackOrigin } from '@/server/config/env';
import { getSupabaseAdmin } from '@/server/db/supabase';
import { randomTokenHex, sha256Hex, timingSafeCompare } from '@/server/security/crypto';

export const SESSION_COOKIE_NAME = 'ct_session';
const SESSION_TTL_DAYS = 180;

export function jsonNoStore(body: unknown, status = 200, extraHeaders?: Record<string, string>): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      ...extraHeaders,
    },
  });
}

export function buildSessionSetCookieHeader(rawToken: string): string {
  const env = getEnv();
  const maxAge = SESSION_TTL_DAYS * 86_400;
  const parts = [
    `${SESSION_COOKIE_NAME}=${rawToken}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (isHttpsOrigin(env.APP_ORIGIN)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearSessionCookieHeader(): string {
  const env = getEnv();
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isHttpsOrigin(env.APP_ORIGIN)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return part.slice(idx + 1).trim();
    }
  }
  return null;
}

/**
 * Strict same-origin CSRF guard derived from APP_ORIGIN (immune to plain-HTTP cloudflared backend URLs).
 * Explicitly rejects 403 when BOTH Origin and Referer are absent!
 */
export function verifySameOriginCsrf(req: Request, appOrigin = getEnv().APP_ORIGIN): boolean {
  const secFetchSite = req.headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  const originHeader = req.headers.get('origin');
  if (originHeader) {
    try {
      return new URL(originHeader).origin === appOrigin;
    } catch {
      return false;
    }
  }

  const refererHeader = req.headers.get('referer');
  if (refererHeader) {
    try {
      return new URL(refererHeader).origin === appOrigin;
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Resolves client IP for per-IP brute-force rate limiting.
 * Accepts CF-Connecting-IP (Cloudflare edge), or trusted reverse-proxy X-Forwarded-For / X-Real-IP
 * (e.g., Caddy `header_up X-Forwarded-For {remote_host}` on an internal loopback-bound container).
 * Permits '127.0.0.1' fallback ONLY when APP_ORIGIN is loopback (local dev/Playwright/Docker smoke);
 * fails closed (returns null -> 403) in production when no client IP header is present.
 */
export function resolveClientIp(
  req: Request,
  options: { allowForwardedClientIp?: boolean; appOrigin?: string } = {}
): string | null {
  const appOrigin = options.appOrigin ?? getEnv().APP_ORIGIN;

  if (options.allowForwardedClientIp) {
    const forwarded = req.headers.get('x-client-ip')?.trim();
    if (forwarded) return forwarded;
  }

  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;

  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const parts = xff
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    const rightmost = parts[parts.length - 1];
    if (rightmost) return rightmost;
  }

  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;

  if (isLoopbackOrigin(appOrigin)) {
    return '127.0.0.1';
  }

  return null;
}

export async function createOwnerSession(userAgent: string | null): Promise<{ rawToken: string; tokenHash: string }> {
  const db = getSupabaseAdmin();
  const rawToken = randomTokenHex(32);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86_400_000).toISOString();

  const { error } = await db.from('sessions').insert({
    token_hash: tokenHash,
    user_agent: userAgent?.slice(0, 250) ?? null,
    expires_at: expiresAt,
  });

  if (error) {
    throw new Error(`Failed to create owner session: ${error.message}`);
  }

  return { rawToken, tokenHash };
}

export async function requireOwnerSession(
  req: Request
): Promise<{ ok: true; tokenHash: string } | { ok: false; response: NextResponse }> {
  if (!getEnv().AUTH_REQUIRED) {
    return { ok: true, tokenHash: 'open-access-mode' };
  }

  const rawToken = parseCookieValue(req.headers.get('cookie'), SESSION_COOKIE_NAME);
  if (!rawToken) {
    return { ok: false, response: jsonNoStore({ error: 'UNAUTHORIZED' }, 401) };
  }

  const tokenHash = sha256Hex(rawToken);
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('sessions')
    .select('token_hash, expires_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (error || !data || Date.parse(data.expires_at) <= Date.now()) {
    return {
      ok: false,
      response: jsonNoStore(
        { error: 'UNAUTHORIZED' },
        401,
        { 'Set-Cookie': buildClearSessionCookieHeader() }
      ),
    };
  }

  void db
    .from('sessions')
    .update({ last_seen_at: new Date().toISOString() })
    .eq('token_hash', tokenHash)
    .then(() => undefined, () => undefined);

  return { ok: true, tokenHash };
}

export function requireOwnerMutation(req: Request): NextResponse | null {
  if (!verifySameOriginCsrf(req)) {
    return jsonNoStore({ error: 'CSRF_FORBIDDEN' }, 403);
  }
  return null;
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.get('authorization');
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

export function requireGateSecret(req: Request): NextResponse | null {
  const token = extractBearerToken(req);
  if (!token || !timingSafeCompare(token, getEnv().CULTIVATION_GATE_SECRET)) {
    return jsonNoStore({ error: 'UNAUTHORIZED' }, 401);
  }
  return null;
}

export function requireCronSecret(req: Request): NextResponse | null {
  const token = extractBearerToken(req);
  if (!token || !timingSafeCompare(token, getEnv().CRON_SECRET)) {
    return jsonNoStore({ error: 'UNAUTHORIZED' }, 401);
  }
  return null;
}

export function requireIdempotencyKey(
  req: Request
): { ok: true; key: string } | { ok: false; response: NextResponse } {
  const key = req.headers.get('idempotency-key')?.trim();
  if (!key || key.length < 8 || key.length > 128) {
    return {
      ok: false,
      response: jsonNoStore({ error: 'IDEMPOTENCY_KEY_REQUIRED' }, 400),
    };
  }
  return { ok: true, key };
}
