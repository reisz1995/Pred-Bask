import { NextRequest, NextResponse } from 'next/server';
import {
  extractPlayByPlayFeedUrl,
  fetchBasketballGameDetail,
  fetchPlayByPlay,
  sleep,
} from '@/lib/365scores/collector';
import { normalizeGamePayload } from '@/lib/365scores/normalizer';
import { buildSnapshotDocument } from '@/lib/365scores/snapshot';
import type { NormalizedBasketballGame } from '@/lib/365scores/types';
import {
  findOddsForNormalizedGame,
  prepareBatchOddsContext,
  type BatchGameHint,
} from '@/lib/odds-api/client';
import {
  consumeRateLimit,
  getClientKey,
  isAuthorizedRequest,
  pruneRateLimitBuckets,
} from '@/lib/rate-limit';

// Lotes de até 40 jogos + PBP podem passar do limite padrão da função.
export const maxDuration = 300;

/**
 * Busca play-by-play apenas para jogos ao vivo. É o caso em que o snapshot
 * de Q4 é relevante; jogos encerrados/agendados não precisam do custo extra.
 */
async function fetchLivePlayByPlay(
  normalized: NormalizedBasketballGame,
  raw: Record<string, unknown>
): Promise<Record<string, unknown> | null> {
  if (normalized.status !== 'live') return null;
  const feedUrl = extractPlayByPlayFeedUrl(raw);
  return feedUrl ? fetchPlayByPlay(feedUrl) : null;
}

function parseGamesMeta(raw: unknown, allowedIds: Set<number>): BatchGameHint[] {
  if (!Array.isArray(raw)) return [];
  const hints: BatchGameHint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const gameId =
      typeof obj.gameId === 'number'
        ? obj.gameId
        : parseInt(String(obj.gameId ?? ''), 10);
    if (!Number.isFinite(gameId) || !allowedIds.has(gameId)) continue;
    hints.push({
      gameId,
      competitionName:
        typeof obj.competitionName === 'string' ? obj.competitionName : undefined,
      country: typeof obj.country === 'string' ? obj.country : undefined,
      homeName: typeof obj.homeName === 'string' ? obj.homeName : undefined,
      awayName: typeof obj.awayName === 'string' ? obj.awayName : undefined,
      startTime: typeof obj.startTime === 'string' ? obj.startTime : null,
    });
  }
  return hints;
}

export async function POST(req: NextRequest) {
  try {
    if (!isAuthorizedRequest(req)) {
      return NextResponse.json(
        { error: 'Não autorizado. Envie o token da API.' },
        { status: 401 }
      );
    }

    pruneRateLimitBuckets();
    const limit = consumeRateLimit(
      `collect:${getClientKey(req)}`,
      6,
      60_000
    );
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Limite de coletas em lote excedido. Tente novamente em ${limit.retryAfterSeconds}s.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSeconds) },
        }
      );
    }

    const body = (await req.json()) as {
      gameIds?: unknown;
      gamesMeta?: unknown;
      delayMs?: unknown;
    };

    if (!Array.isArray(body.gameIds) || body.gameIds.length === 0) {
      return NextResponse.json(
        { error: 'Envie um array não vazio de gameIds para coleta em lote.' },
        { status: 400 }
      );
    }

    const uniqueIds = Array.from(
      new Set(
        body.gameIds
          .map((id) => (typeof id === 'number' ? id : parseInt(String(id), 10)))
          .filter((id) => Number.isFinite(id) && id > 0)
      )
    ).slice(0, 40);

    if (uniqueIds.length === 0) {
      return NextResponse.json(
        { error: 'Nenhum gameId válido encontrado na requisição.' },
        { status: 400 }
      );
    }

    const allowedIdSet = new Set(uniqueIds);
    const gamesMeta = parseGamesMeta(body.gamesMeta, allowedIdSet);

    // Enforce >= 500ms delay between requests as required
    const requestedDelay =
      typeof body.delayMs === 'number' ? body.delayMs : 500;
    const delayMs = Math.max(500, Math.min(2000, requestedDelay));

    const encoder = new TextEncoder();

    let cancelled = false;

    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;

        const close = () => {
          if (closed) return;
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream já encerrado/abortado.
          }
        };

        const sendEvent = (event: string, data: unknown) => {
          if (closed || cancelled) return;
          const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
          try {
            controller.enqueue(encoder.encode(payload));
          } catch {
            closed = true;
          }
        };

        req.signal.addEventListener('abort', () => {
          cancelled = true;
          close();
        });

        try {
          // Fetch The Odds API v4 Totals once for the selected batch's leagues (never on discovery/inspect)
          const batchOddsCtx = await prepareBatchOddsContext(gamesMeta);

          const collected: NormalizedBasketballGame[] = [];
          let errorCount = 0;

          for (let i = 0; i < uniqueIds.length; i++) {
            if (cancelled) break;
            const gameId = uniqueIds[i];

            sendEvent('progress', {
              index: i + 1,
              total: uniqueIds.length,
              gameId,
              status: 'fetching',
            });

            try {
              const raw = await fetchBasketballGameDetail(gameId);
              const normalized = normalizeGamePayload(raw);

              const matchedTotals = findOddsForNormalizedGame(batchOddsCtx, {
                competitionName: normalized.competition_name,
                country: normalized.country,
                homeName: normalized.home_team.name,
                awayName: normalized.away_team.name,
                startTime: normalized.start_time,
              });

              if (matchedTotals) {
                normalized.market_odds = {
                  ...normalized.market_odds,
                  total_line: matchedTotals.linha_principal,
                  over_odds: matchedTotals.odd_over,
                  under_odds: matchedTotals.odd_under,
                  linha_principal: matchedTotals.linha_principal,
                  odd_over: matchedTotals.odd_over,
                  odd_under: matchedTotals.odd_under,
                  bookmaker: matchedTotals.bookmaker,
                  last_update: matchedTotals.last_update,
                };
              }

              const pbpPayload = await fetchLivePlayByPlay(normalized, raw);
              const snapshot = buildSnapshotDocument(normalized, raw, pbpPayload);
              collected.push(normalized);

              sendEvent('progress', {
                index: i + 1,
                total: uniqueIds.length,
                gameId,
                status: 'done',
                game: normalized,
                snapshot,
                raw,
              });
            } catch (err) {
              errorCount++;
              const msg =
                err instanceof Error ? err.message : 'Erro ao coletar partida.';
              sendEvent('progress', {
                index: i + 1,
                total: uniqueIds.length,
                gameId,
                status: 'error',
                error: msg,
              });
            }

            if (i < uniqueIds.length - 1 && !cancelled) {
              await sleep(delayMs);
            }
          }

          if (!cancelled) {
            sendEvent('complete', {
              collectedCount: collected.length,
              errorCount,
              delayMs,
              oddsApi: {
                enabled: batchOddsCtx.enabled,
                sportKeysQueried: batchOddsCtx.sportKeysQueried,
                creditsUsed: batchOddsCtx.creditsUsedThisBatch,
                remainingCredits: batchOddsCtx.lastRemainingCredits,
              },
              games: collected,
            });
          }
        } catch (err) {
          const message =
            err instanceof Error
              ? err.message
              : 'Erro interno ao processar lote.';
          sendEvent('error', { error: message });
        } finally {
          close();
        }
      },
      cancel() {
        cancelled = true;
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro interno ao processar lote.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
