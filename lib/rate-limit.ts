import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';

/**
 * Rate limit em memória, suficiente para uma instância.
 * Em ambientes serverless com múltiplas instâncias, combine com um limite
 * no edge/proxy (ex.: Vercel WAF, Cloudflare) para proteção global.
 */

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

const UI_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function getClientKey(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return (
    req.headers.get('x-real-ip') ??
    req.headers.get('cf-connecting-ip') ??
    'unknown'
  );
}

export function consumeRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000)
      ),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: 0,
  };
}

/** Limpeza preguiçosa para evitar crescimento indefinido do Map. */
export function pruneRateLimitBuckets(): void {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

function safeEqualStrings(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a).digest();
  const hashB = createHash('sha256').update(b).digest();
  return timingSafeEqual(hashA, hashB);
}

/**
 * Gera um token efêmero assinado por HMAC no servidor para que a UI
 * autentique nas rotas `/api/*` sem expor `PREDBASK_API_TOKEN` nem usar `NEXT_PUBLIC_`.
 */
export function createUiSessionToken(): string | null {
  const expected = process.env.PREDBASK_API_TOKEN?.trim();
  if (!expected) return null;
  const ts = String(Date.now());
  const sig = createHmac('sha256', expected).update(ts).digest('hex');
  return `${ts}.${sig}`;
}

function verifyUiSessionToken(token: string, secret: string): boolean {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return false;
  const ts = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!/^\d+$/.test(ts) || !/^[a-f0-9]+$/i.test(sig)) return false;

  const issuedAt = Number(ts);
  const age = Date.now() - issuedAt;
  if (!Number.isFinite(issuedAt) || age < -60_000 || age > UI_SESSION_TTL_MS) {
    return false;
  }

  const expectedSig = createHmac('sha256', secret).update(ts).digest('hex');
  return safeEqualStrings(sig, expectedSig);
}

/**
 * Token opcional: se PREDBASK_API_TOKEN estiver definido no servidor, exige
 * `Authorization: Bearer <token>`, `x-api-key: <token>` ou token efêmero
 * assinado (`x-predbask-session`) emitido pelo Server Component da UI.
 * Sem a variável, a API continua aberta (apenas com rate limit).
 */
export function isAuthorizedRequest(req: NextRequest): boolean {
  const expected = process.env.PREDBASK_API_TOKEN?.trim();
  if (!expected) return true;

  const auth = req.headers.get('authorization') ?? '';
  const bearer = auth.toLowerCase().startsWith('bearer ')
    ? auth.slice(7).trim()
    : null;
  const provided = bearer ?? req.headers.get('x-api-key')?.trim() ?? null;
  if (provided && safeEqualStrings(provided, expected)) {
    return true;
  }

  const uiSession = req.headers.get('x-predbask-session')?.trim();
  if (uiSession && verifyUiSessionToken(uiSession, expected)) {
    return true;
  }

  return false;
}
