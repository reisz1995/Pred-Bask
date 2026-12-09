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
