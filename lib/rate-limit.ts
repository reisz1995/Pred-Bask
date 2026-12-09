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

/**
 * Token opcional: se PREDBASK_API_TOKEN estiver definido, exige
 * `Authorization: Bearer <token>` ou `x-api-key: <token>`.
 * Sem a variável, a API continua aberta (apenas com rate limit).
 */
export function isAuthorizedRequest(req: NextRequest): boolean {
  const expected = process.env.PREDBASK_API_TOKEN;
  if (!expected) return true;

  const auth = req.headers.get('authorization') ?? '';
  const bearer = auth.toLowerCase().startsWith('bearer ')
    ? auth.slice(7).trim()
    : null;
  const provided = bearer ?? req.headers.get('x-api-key')?.trim() ?? null;
  return provided === expected;
}
