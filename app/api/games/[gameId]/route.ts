import { NextRequest, NextResponse } from 'next/server';
import {
  extractPlayByPlayFeedUrl,
  fetchBasketballGameDetail,
  fetchPlayByPlay,
} from '@/lib/365scores/collector';
import { normalizeGamePayload } from '@/lib/365scores/normalizer';
import { buildSnapshotDocument } from '@/lib/365scores/snapshot';
import {
  consumeRateLimit,
  getClientKey,
  isAuthorizedRequest,
  pruneRateLimitBuckets,
} from '@/lib/rate-limit';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ gameId: string }> }
) {
  try {
    if (!isAuthorizedRequest(req)) {
      return NextResponse.json(
        { error: 'Não autorizado. Envie o token da API.' },
        { status: 401 }
      );
    }

    pruneRateLimitBuckets();
    const limit = consumeRateLimit(
      `game:${getClientKey(req)}`,
      90,
      60_000
    );
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Limite de consultas excedido. Tente novamente em ${limit.retryAfterSeconds}s.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSeconds) },
        }
      );
    }

    const { gameId: gameIdStr } = await context.params;
    const gameId = parseInt(gameIdStr, 10);

    if (!Number.isFinite(gameId) || gameId <= 0) {
      return NextResponse.json(
        { error: 'gameId inválido. Informe um número inteiro positivo.' },
        { status: 400 }
      );
    }

    const raw = await fetchBasketballGameDetail(gameId);
    const normalized = normalizeGamePayload(raw);

    let pbpPayload: Record<string, unknown> | null = null;
    const feedUrl = extractPlayByPlayFeedUrl(raw);

    if (feedUrl) {
      pbpPayload = await fetchPlayByPlay(feedUrl);
    }

    const snapshot = buildSnapshotDocument(normalized, raw, pbpPayload);

    return NextResponse.json({
      normalized,
      snapshot,
      raw,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro desconhecido ao buscar partida.';
    return NextResponse.json(
      { error: `Falha ao coletar detalhes da partida: ${message}` },
      { status: 502 }
    );
  }
}
