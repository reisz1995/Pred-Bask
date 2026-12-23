import { NextRequest, NextResponse } from 'next/server';
import {
  extractPlayByPlayFeedUrl,
  fetchBasketballGameDetail,
  fetchBasketballGameOdds,
  fetchBasketballGameStatsByQuarters,
  fetchPlayByPlay,
  mergeBetsIntoRawPayload,
  mergeStatsIntoRawPayload,
  shouldFetchBetLines,
  sleep,
} from '@/lib/365scores/collector';
import { normalizeGamePayload } from '@/lib/365scores/normalizer';
import { validateSnapshotIntegrity } from '@/lib/365scores/sanitizer';
import { fetchCompetitionStandings } from '@/lib/365scores/season-context';
import { buildSnapshotBundle } from '@/lib/365scores/snapshot';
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

    // Fetch síncrono paralelo de detalhes/boxscore, estatísticas oficiais por quarto e odds no mesmo timestamp (delta_t ~ 0).
    let [rawDetail, betsPayload, statsBundle] = await Promise.all([
      fetchBasketballGameDetail(gameId),
      fetchBasketballGameOdds(gameId),
      fetchBasketballGameStatsByQuarters(gameId, { includeQ1Q3: true }),
    ]);

    if (!betsPayload && shouldFetchBetLines(rawDetail)) {
      betsPayload = await fetchBasketballGameOdds(gameId);
    }

    let raw = mergeStatsIntoRawPayload(
      mergeBetsIntoRawPayload(rawDetail, betsPayload),
      statsBundle.fullStats,
      statsBundle.q4Stats,
      {
        q1StatsPayload: statsBundle.q1Stats,
        q2StatsPayload: statsBundle.q2Stats,
        q3StatsPayload: statsBundle.q3Stats,
      }
    );
    let normalized = normalizeGamePayload(raw);

    // Se houver dessincronização ao vivo entre placar e arremessos, tenta 1 re-fetch síncrono.
    if (normalized.status === 'live' && normalized.score_mismatch) {
      await sleep(350);
      const [retryDetail, retryBets, retryStats] = await Promise.all([
        fetchBasketballGameDetail(gameId),
        fetchBasketballGameOdds(gameId),
        fetchBasketballGameStatsByQuarters(gameId, { includeQ1Q3: true }),
      ]);
      const retryRaw = mergeStatsIntoRawPayload(
        mergeBetsIntoRawPayload(retryDetail, retryBets ?? betsPayload),
        retryStats.fullStats ?? statsBundle.fullStats,
        retryStats.q4Stats ?? statsBundle.q4Stats,
        {
          q1StatsPayload: retryStats.q1Stats ?? statsBundle.q1Stats,
          q2StatsPayload: retryStats.q2Stats ?? statsBundle.q2Stats,
          q3StatsPayload: retryStats.q3Stats ?? statsBundle.q3Stats,
        }
      );
      const retryNormalized = normalizeGamePayload(retryRaw);
      if (!retryNormalized.score_mismatch) {
        rawDetail = retryDetail;
        raw = retryRaw;
        normalized = retryNormalized;
        statsBundle = retryStats;
      }
    }

    const feedUrl = extractPlayByPlayFeedUrl(rawDetail);

    const [pbpPayload, standingsPayload] = await Promise.all([
      feedUrl ? fetchPlayByPlay(feedUrl) : Promise.resolve(null),
      fetchCompetitionStandings(normalized.competition_id),
    ]);

    const { snapshot, s1Meta } = buildSnapshotBundle(
      normalized,
      raw,
      pbpPayload,
      standingsPayload
    );
    const integrityGate = validateSnapshotIntegrity(snapshot);

    return NextResponse.json({
      normalized,
      snapshot,
      s1Meta,
      integrityGate,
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
