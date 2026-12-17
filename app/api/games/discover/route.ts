import { NextRequest, NextResponse } from 'next/server';
import {
  buildAllScoresUrl,
  buildCurrentGamesUrl,
  fetchBasketballGamesByDateRange,
  fetchCurrentBasketballGames,
} from '@/lib/365scores/collector';
import { extractDiscoveryFrom365 } from '@/lib/365scores/normalizer';
import {
  consumeRateLimit,
  getClientKey,
  isAuthorizedRequest,
  pruneRateLimitBuckets,
} from '@/lib/rate-limit';

const DATE_REGEX = /^\d{2}\/\d{2}\/\d{4}$/;

export async function GET(req: NextRequest) {
  try {
    if (!isAuthorizedRequest(req)) {
      return NextResponse.json(
        { error: 'Não autorizado. Envie o token da API.' },
        { status: 401 }
      );
    }

    pruneRateLimitBuckets();
    const limit = consumeRateLimit(
      `discover:${getClientKey(req)}`,
      60,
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

    const { searchParams } = new URL(req.url);
    const mode = searchParams.get('mode') === 'date_range' ? 'date_range' : 'current';
    const startDate = searchParams.get('startDate')?.trim() ?? '';
    const endDate = searchParams.get('endDate')?.trim() ?? '';
    const compFilterParam = searchParams.get('competitionIds')?.trim() ?? '';

    let rawPayload: Record<string, unknown>;
    let sourceUrl: string;

    if (mode === 'date_range') {
      if (!DATE_REGEX.test(startDate) || !DATE_REGEX.test(endDate)) {
        return NextResponse.json(
          {
            error:
              'Formato de data inválido. Utilize DD/MM/AAAA para startDate e endDate.',
          },
          { status: 400 }
        );
      }
      sourceUrl = buildAllScoresUrl(startDate, endDate);
      rawPayload = await fetchBasketballGamesByDateRange(startDate, endDate);
    } else {
      sourceUrl = buildCurrentGamesUrl();
      rawPayload = await fetchCurrentBasketballGames();
    }

    const onlyPro = searchParams.get('onlyPro') !== 'false';
    const { games, competitions } = extractDiscoveryFrom365(rawPayload);

    let filteredCompetitions = onlyPro
      ? competitions.filter((c) => c.is_professional !== false)
      : competitions;
    let filteredGames = onlyPro
      ? games.filter((g) => g.is_professional !== false)
      : games;

    if (compFilterParam) {
      const allowedIds = new Set(
        compFilterParam
          .split(',')
          .map((s) => parseInt(s.trim(), 10))
          .filter((n) => Number.isFinite(n))
      );
      if (allowedIds.size > 0) {
        filteredGames = filteredGames.filter(
          (g) => g.competition_id !== null && allowedIds.has(g.competition_id)
        );
        filteredCompetitions = filteredCompetitions.filter((c) =>
          allowedIds.has(c.id)
        );
      }
    }

    return NextResponse.json({
      sourceUrl,
      fetchedAt: new Date().toISOString(),
      competitions: filteredCompetitions,
      games: filteredGames,
      totalCount: filteredGames.length,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro desconhecido ao consultar 365Scores.';
    return NextResponse.json(
      { error: `Falha na descoberta multi-liga (sports=2): ${message}` },
      { status: 502 }
    );
  }
}
