import { NextRequest, NextResponse } from 'next/server';
import {
  fetchBasketballGameDetail,
  fetchPlayByPlay,
} from '@/lib/365scores/collector';
import { normalizeGamePayload } from '@/lib/365scores/normalizer';
import { buildSnapshotDocument } from '@/lib/365scores/snapshot';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ gameId: string }> }
) {
  try {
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
    const rawGame =
      raw.game && typeof raw.game === 'object'
        ? (raw.game as Record<string, unknown>)
        : null;
    const pbpObj =
      rawGame?.playByPlay && typeof rawGame.playByPlay === 'object'
        ? (rawGame.playByPlay as Record<string, unknown>)
        : null;
    const feedUrl =
      typeof pbpObj?.feedURL === 'string' ? pbpObj.feedURL : null;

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
