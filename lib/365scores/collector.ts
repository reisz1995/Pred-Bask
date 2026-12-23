const BASE_URL = 'https://webws.365scores.com/web';

export const MANDATORY_365_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  Origin: 'https://www.365scores.com',
  Referer: 'https://www.365scores.com/',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
};

const DEFAULT_PARAMS =
  'appTypeId=5&langId=31&timezoneName=America%2FFortaleza&userCountryId=21&sports=2';

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface FetchOptions {
  timeoutMs?: number;
  maxRetries?: number;
}

export async function fetch365Json<T = Record<string, unknown>>(
  url: string,
  options: FetchOptions = {}
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 9000;
  const maxRetries = options.maxRetries ?? 2;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: MANDATORY_365_HEADERS,
        signal: controller.signal,
        cache: 'no-store',
      });

      clearTimeout(timer);

      if (!response.ok) {
        const retryable = response.status === 429 || response.status >= 500;
        if (retryable && attempt < maxRetries) {
          await sleep(600 * (attempt + 1));
          continue;
        }
        // 4xx não transitório falha rápido; não repete sem sleep.
        throw new Error(
          `365Scores API respondeu com HTTP ${response.status} (${response.statusText})`
        );
      }

      const data = (await response.json()) as T;
      return data;
    } catch (err) {
      clearTimeout(timer);
      const errorObj = err instanceof Error ? err : new Error(String(err));
      lastError = errorObj;

      const isAbortOrNetwork =
        errorObj.name === 'AbortError' ||
        errorObj.message.toLowerCase().includes('timeout') ||
        errorObj.message.toLowerCase().includes('fetch failed') ||
        errorObj.message.toLowerCase().includes('network');

      if (isAbortOrNetwork && attempt < maxRetries) {
        await sleep(600 * (attempt + 1));
        continue;
      }

      // Erro não transitório (ou tentativas esgotadas): não insiste.
      throw lastError;
    }
  }

  throw lastError ?? new Error('Falha ao consultar API do 365Scores.');
}

export function buildCurrentGamesUrl(): string {
  return `${BASE_URL}/games/current/?${DEFAULT_PARAMS}&withBestOdds=true`;
}

export function buildAllScoresUrl(startDate: string, endDate: string): string {
  const start = encodeURIComponent(startDate);
  const end = encodeURIComponent(endDate);
  return `${BASE_URL}/games/allscores/?${DEFAULT_PARAMS}&startDate=${start}&endDate=${end}&withBestOdds=true`;
}

export function buildGameDetailsUrl(gameId: number): string {
  return `${BASE_URL}/game/?appTypeId=5&langId=31&timezoneName=America%2FFortaleza&userCountryId=21&gameId=${gameId}`;
}

export function buildBetLinesUrl(gameId: number, userCountryId = 1): string {
  return `${BASE_URL}/bets/lines/?appTypeId=5&langId=31&timezoneName=America%2FFortaleza&userCountryId=${userCountryId}&games=${gameId}&withAllLines=true`;
}

export function buildGameStatsUrl(gameId: number, filterId?: number): string {
  const base = `${BASE_URL}/game/stats/?appTypeId=5&langId=31&timezoneName=America%2FFortaleza&userCountryId=21&games=${gameId}`;
  return typeof filterId === 'number' && Number.isFinite(filterId)
    ? `${base}&filterId=${filterId}`
    : base;
}

export async function fetchCurrentBasketballGames() {
  const url = buildCurrentGamesUrl();
  return fetch365Json<Record<string, unknown>>(url);
}

export async function fetchBasketballGamesByDateRange(
  startDate: string,
  endDate: string
) {
  const url = buildAllScoresUrl(startDate, endDate);
  return fetch365Json<Record<string, unknown>>(url);
}

export async function fetchBasketballGameDetail(gameId: number) {
  const url = buildGameDetailsUrl(gameId);
  return fetch365Json<Record<string, unknown>>(url);
}

export function shouldFetchBetLines(
  raw: Record<string, unknown> | null | undefined
): boolean {
  const rawGame =
    raw?.game && typeof raw.game === 'object'
      ? (raw.game as Record<string, unknown>)
      : raw;
  if (!rawGame || typeof rawGame !== 'object') return false;
  if (rawGame.hasBets === true) return true;
  return Array.isArray(rawGame.lineTypesIds) && rawGame.lineTypesIds.length > 0;
}

/**
 * Busca linhas de odds (Total, Spread, Moneyline) no endpoint /web/bets/lines/.
 * Tenta userCountryId=1 (Bet365) primeiro e faz fallback para userCountryId=21 (365Scores)
 * caso o mercado não esteja disponível no primeiro catálogo.
 */
export async function fetchBasketballGameOdds(
  gameId: number
): Promise<Record<string, unknown> | null> {
  for (const countryId of [1, 21]) {
    try {
      const payload = await fetch365Json<Record<string, unknown>>(
        buildBetLinesUrl(gameId, countryId),
        { timeoutMs: 4500, maxRetries: 0 }
      );
      const lines = Array.isArray(payload?.lines) ? payload.lines : [];
      if (lines.length > 0) {
        return payload;
      }
    } catch {
      // Falha silenciosa: não interrompe coleta do boxscore/estatísticas.
    }
  }
  return null;
}

export function mergeBetsIntoRawPayload(
  raw: Record<string, unknown>,
  betsPayload: Record<string, unknown> | null
): Record<string, unknown> {
  if (!betsPayload) return raw;
  const lines = Array.isArray(betsPayload.lines) ? betsPayload.lines : [];
  const bookmakers = Array.isArray(betsPayload.bookmakers)
    ? betsPayload.bookmakers
    : [];
  if (lines.length === 0) return raw;

  const rawGame =
    raw.game && typeof raw.game === 'object' && !Array.isArray(raw.game)
      ? (raw.game as Record<string, unknown>)
      : null;

  return {
    ...raw,
    bookmakers: bookmakers.length > 0 ? bookmakers : raw.bookmakers,
    betsLines: lines,
    ...(rawGame
      ? {
          game: {
            ...rawGame,
            betsLines: lines,
          },
        }
      : {}),
  };
}

function findQ4StatsFilterId(
  statsPayload: Record<string, unknown> | null
): number | null {
  if (!statsPayload || !Array.isArray(statsPayload.statisticsFilters)) {
    return null;
  }
  for (const item of statsPayload.statisticsFilters) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const filterId =
      typeof obj.filterId === 'number'
        ? obj.filterId
        : Number(obj.filterId);
    const name = String(obj.name ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    if (
      Number.isFinite(filterId) &&
      filterId > 0 &&
      (name === 'q4' ||
        name === '4q' ||
        name === '4' ||
        name.startsWith('4o q') ||
        name.includes('4th') ||
        name === 'quarto 4')
    ) {
      return filterId;
    }
  }
  return null;
}

/**
 * Busca estatísticas oficiais por equipe no endpoint /web/game/stats/,
 * que retorna métricas avançadas da NBA/NCAAB ausentes no lineups do /web/game/
 * (ex.: Pontos de Segunda Chance, Garrafão, Contra-Ataque, Pós-Turnovers, Vantagem).
 */
export async function fetchBasketballGameStats(
  gameId: number,
  filterId?: number
): Promise<Record<string, unknown> | null> {
  try {
    const payload = await fetch365Json<Record<string, unknown>>(
      buildGameStatsUrl(gameId, filterId),
      { timeoutMs: 5000, maxRetries: 1 }
    );
    const stats = Array.isArray(payload?.statistics) ? payload.statistics : [];
    return stats.length > 0 ? payload : null;
  } catch {
    return null;
  }
}

export async function fetchBasketballGameStatsWithQ4(
  gameId: number
): Promise<{
  fullStats: Record<string, unknown> | null;
  q4Stats: Record<string, unknown> | null;
}> {
  const fullStats = await fetchBasketballGameStats(gameId);
  if (!fullStats) {
    return { fullStats: null, q4Stats: null };
  }
  const q4FilterId = findQ4StatsFilterId(fullStats);
  if (q4FilterId === null) {
    return { fullStats, q4Stats: null };
  }
  const q4Stats = await fetchBasketballGameStats(gameId, q4FilterId);
  return { fullStats, q4Stats };
}

export function mergeStatsIntoRawPayload(
  raw: Record<string, unknown>,
  statsPayload: Record<string, unknown> | null,
  q4StatsPayload?: Record<string, unknown> | null
): Record<string, unknown> {
  const fullStatistics = Array.isArray(statsPayload?.statistics)
    ? statsPayload.statistics
    : [];
  const q4Statistics = Array.isArray(q4StatsPayload?.statistics)
    ? q4StatsPayload.statistics
    : [];
  const statisticsFilters = Array.isArray(statsPayload?.statisticsFilters)
    ? statsPayload.statisticsFilters
    : undefined;

  if (fullStatistics.length === 0 && q4Statistics.length === 0) {
    return raw;
  }

  const rawGame =
    raw.game && typeof raw.game === 'object' && !Array.isArray(raw.game)
      ? (raw.game as Record<string, unknown>)
      : null;

  return {
    ...raw,
    ...(fullStatistics.length > 0 ? { statistics: fullStatistics } : {}),
    ...(statisticsFilters ? { statisticsFilters } : {}),
    ...(q4Statistics.length > 0 ? { q4Statistics } : {}),
    ...(rawGame
      ? {
          game: {
            ...rawGame,
            ...(fullStatistics.length > 0 ? { statistics: fullStatistics } : {}),
            ...(statisticsFilters ? { statisticsFilters } : {}),
            ...(q4Statistics.length > 0 ? { q4Statistics } : {}),
          },
        }
      : {}),
  };
}

function is365ScoresHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === '365scores.com' || host.endsWith('.365scores.com');
}

/** Extrai a URL do feed de play-by-play do payload de detalhe do jogo. */
export function extractPlayByPlayFeedUrl(
  raw: Record<string, unknown> | null | undefined
): string | null {
  const rawGame =
    raw?.game && typeof raw.game === 'object'
      ? (raw.game as Record<string, unknown>)
      : null;
  const pbp =
    rawGame?.playByPlay && typeof rawGame.playByPlay === 'object'
      ? (rawGame.playByPlay as Record<string, unknown>)
      : null;
  return typeof pbp?.feedURL === 'string' && pbp.feedURL.trim()
    ? pbp.feedURL.trim()
    : null;
}

export async function fetchPlayByPlay(
  feedUrl: string
): Promise<Record<string, unknown> | null> {
  try {
    const parsed = new URL(feedUrl);
    if (parsed.protocol !== 'https:' || !is365ScoresHost(parsed.hostname)) {
      return null;
    }
    return await fetch365Json<Record<string, unknown>>(feedUrl, {
      timeoutMs: 4500,
      maxRetries: 0,
    });
  } catch {
    return null;
  }
}
