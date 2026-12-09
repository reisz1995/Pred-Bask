export interface OddsApiSport {
  key: string;
  group: string;
  title: string;
  description: string;
  active: boolean;
  has_outrights: boolean;
}

export interface OddsApiOutcome {
  name: string;
  price: number;
  point?: number;
}

export interface OddsApiMarket {
  key: string;
  last_update?: string;
  outcomes: OddsApiOutcome[];
}

export interface OddsApiBookmaker {
  key: string;
  title: string;
  last_update?: string;
  markets: OddsApiMarket[];
}

export interface OddsApiEvent {
  id: string;
  sport_key: string;
  sport_title?: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers?: OddsApiBookmaker[];
}

export interface OddsApiTotalsLine {
  linha_principal: number;
  odd_over: number;
  odd_under: number;
  bookmaker: string;
  last_update: string | null;
}

export interface BatchGameHint {
  gameId: number;
  competitionName?: string;
  country?: string;
  homeName?: string;
  awayName?: string;
  startTime?: string | null;
}

export interface BatchOddsContext {
  enabled: boolean;
  eventsBySportKey: Map<string, OddsApiEvent[]>;
  sportKeysQueried: string[];
  creditsUsedThisBatch: number;
  lastRemainingCredits: number | null;
  /** Lista ativa usada para priorizar o sport_key correto por competição. */
  activeSports: OddsApiSport[];
}

const ODDS_API_BASE = 'https://api.the-odds-api.com/v4';
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

const GENERIC_TEAM_TOKENS = new Set([
  'bc',
  'bk',
  'kk',
  'sc',
  'sk',
  'fc',
  'ac',
  'as',
  'cb',
  'cd',
  'cf',
  'ud',
  'club',
  'clube',
  'basket',
  'basketball',
  'baloncesto',
  'pallacanestro',
  'basquete',
  'basquetebol',
  'team',
  'de',
  'do',
  'da',
  'del',
  'la',
  'el',
  'w',
  'f',
  'm',
]);

function getOddsApiKey(): string | null {
  const key = process.env.THE_ODDS_API_KEY?.trim();
  if (!key || key === 'MY_THE_ODDS_API_KEY') {
    return null;
  }
  return key;
}

function logQuotaHeaders(context: string, headers: Headers): {
  remaining: number | null;
  used: number | null;
} {
  const remRaw = headers.get('x-requests-remaining');
  const usedRaw = headers.get('x-requests-used');
  const remaining = remRaw !== null ? Number(remRaw) : null;
  const used = usedRaw !== null ? Number(usedRaw) : null;

  console.info(
    `[TheOddsAPI] ${context} | x-requests-remaining=${remRaw ?? 'n/a'} | x-requests-used=${usedRaw ?? 'n/a'}`
  );

  return {
    remaining: remaining !== null && Number.isFinite(remaining) ? remaining : null,
    used: used !== null && Number.isFinite(used) ? used : null,
  };
}

function sanitizeErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.replace(/apiKey=[^&\s]+/gi, 'apiKey=[REDACTED]');
}

async function fetchOddsApiJson<T>(
  url: string,
  context: string
): Promise<{ data: T | null; remaining: number | null; used: number | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    const quota = logQuotaHeaders(context, res.headers);

    if (!res.ok) {
      console.warn(
        `[TheOddsAPI] ${context} retornou HTTP ${res.status} (sem interromper coleta 365Scores).`
      );
      return { data: null, ...quota };
    }

    const data = (await res.json()) as T;
    return { data, ...quota };
  } catch (err) {
    console.warn(
      `[TheOddsAPI] Falha em ${context}: ${sanitizeErrorMessage(err)}`
    );
    return { data: null, remaining: null, used: null };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchActiveBasketballSports(
  apiKey: string
): Promise<{
  sports: OddsApiSport[];
  remaining: number | null;
}> {
  const url = `${ODDS_API_BASE}/sports/?apiKey=${encodeURIComponent(apiKey)}`;
  const { data, remaining } = await fetchOddsApiJson<OddsApiSport[]>(
    url,
    'GET /v4/sports'
  );

  if (!Array.isArray(data)) {
    return { sports: [], remaining };
  }

  const activeBasketball = data.filter(
    (s) => s.group === 'Basketball' && s.active === true
  );

  return { sports: activeBasketball, remaining };
}

function stripAccentsLower(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function normalizeTeamName(name: string): string {
  const cleaned = stripAccentsLower(name)
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ');

  const tokens = cleaned
    .split(/\s+/)
    .filter((t) => t.length > 0 && !GENERIC_TEAM_TOKENS.has(t));

  return tokens.join(' ').trim();
}

function getBigrams(str: string): string[] {
  const s = str.replace(/\s+/g, '');
  if (s.length < 2) return s ? [s] : [];
  const bigrams: string[] = [];
  for (let i = 0; i < s.length - 1; i++) {
    bigrams.push(s.slice(i, i + 2));
  }
  return bigrams;
}

function diceSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;

  const bigramsA = getBigrams(a);
  const bigramsB = getBigrams(b);
  if (bigramsA.length === 0 || bigramsB.length === 0) return 0;

  const counts = new Map<string, number>();
  for (const bg of bigramsA) {
    counts.set(bg, (counts.get(bg) ?? 0) + 1);
  }

  let intersection = 0;
  for (const bg of bigramsB) {
    const c = counts.get(bg) ?? 0;
    if (c > 0) {
      intersection++;
      counts.set(bg, c - 1);
    }
  }

  return (2 * intersection) / (bigramsA.length + bigramsB.length);
}

export function computeTeamSimilarity(nameA: string, nameB: string): number {
  const normA = normalizeTeamName(nameA);
  const normB = normalizeTeamName(nameB);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  if (
    (normA.length >= 4 && normB.includes(normA)) ||
    (normB.length >= 4 && normA.includes(normB))
  ) {
    return 0.9;
  }

  const tokensA = new Set(normA.split(' ').filter((t) => t.length >= 2));
  const tokensB = new Set(normB.split(' ').filter((t) => t.length >= 2));
  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap++;
  }
  const tokenJaccard =
    tokensA.size + tokensB.size - overlap > 0
      ? overlap / (tokensA.size + tokensB.size - overlap)
      : 0;

  const dice = diceSimilarity(normA, normB);
  return Math.max(dice, tokenJaccard * 0.95);
}

export function resolveSportKeysForGames(
  activeSports: OddsApiSport[],
  hints: BatchGameHint[]
): string[] {
  if (activeSports.length === 0 || hints.length === 0) {
    return [];
  }

  const activeByKey = new Map(activeSports.map((s) => [s.key, s]));
  const matchedKeys = new Set<string>();

  const addIfActive = (key: string): boolean => {
    if (activeByKey.has(key)) {
      matchedKeys.add(key);
      return true;
    }
    return false;
  };

  for (const hint of hints) {
    const comp = stripAccentsLower(hint.competitionName ?? '');
    const country = stripAccentsLower(hint.country ?? '');
    if (!comp) continue;

    // Explicit canonical league shortcuts (verified against activeSports allowlist)
    if (comp.includes('wnba') && addIfActive('basketball_wnba')) continue;
    if (
      (comp.includes('g league') || comp.includes('g-league')) &&
      addIfActive('basketball_nba_g_league')
    ) {
      continue;
    }
    if (
      comp === 'nba' ||
      (comp.includes('nba') && !comp.includes('wnba') && !comp.includes('g league'))
    ) {
      if (addIfActive('basketball_nba')) continue;
    }
    if (
      (comp.includes('ncaaw') || (comp.includes('ncaa') && (comp.includes('(f)') || comp.includes('women')))) &&
      addIfActive('basketball_wncaab')
    ) {
      continue;
    }
    if (comp.includes('ncaa') && addIfActive('basketball_ncaab')) continue;
    if (
      (comp.includes('euroleague') || comp.includes('euroliga')) &&
      addIfActive('basketball_euroleague')
    ) {
      continue;
    }
    if (comp.includes('eurocup') && addIfActive('basketball_eurocup')) continue;
    if (
      (comp === 'nbl' || comp.includes('nbl')) &&
      (country.includes('austral') || comp.includes('australia')) &&
      addIfActive('basketball_nbl')
    ) {
      continue;
    }
    if (
      (comp.includes('acb') || comp.includes('liga endesa')) &&
      addIfActive('basketball_spain_acb')
    ) {
      continue;
    }
    // British Basketball League também é "BBL": só mapeie para a liga alemã
    // quando o país/competição indicar Alemanha.
    if (
      (comp.includes('bbl') || comp.includes('bundesliga')) &&
      (country.includes('alem') ||
        country.includes('german') ||
        comp.includes('bundesliga')) &&
      addIfActive('basketball_germany_bbl')
    ) {
      continue;
    }
    if (
      (comp.includes('betclic elite') ||
        comp.includes('pro a') ||
        (comp.includes('lnb') && (country.includes('fran') || comp.includes('franc')))) &&
      addIfActive('basketball_france_lnb')
    ) {
      continue;
    }
    if (
      (comp.includes('lega a') || (comp.includes('serie a') && country.includes('ital'))) &&
      addIfActive('basketball_italy_lega_a')
    ) {
      continue;
    }
    if (
      (comp.includes('bsl') || comp.includes('super lig')) &&
      country.includes('tur') &&
      addIfActive('basketball_turkey_basketbol_super_lig')
    ) {
      continue;
    }
    if (comp === 'nbb' && addIfActive('basketball_brazil_nbb')) continue;
    if (comp === 'cba' && addIfActive('basketball_china_cba')) continue;

    // Generic fallback match against active sport title & key tokens
    for (const sport of activeSports) {
      const sportTitle = stripAccentsLower(sport.title);
      const sportKeyTail = stripAccentsLower(
        sport.key.replace(/^basketball_/, '').replace(/_/g, ' ')
      );

      if (
        (sportTitle.length >= 3 && comp.includes(sportTitle)) ||
        (comp.length >= 3 && sportTitle.includes(comp)) ||
        (sportKeyTail.length >= 3 && comp.includes(sportKeyTail))
      ) {
        matchedKeys.add(sport.key);
      }
    }
  }

  return Array.from(matchedKeys);
}

export function extractMainTotalsFromBookmakers(
  bookmakers: OddsApiBookmaker[] | undefined
): OddsApiTotalsLine | null {
  if (!Array.isArray(bookmakers) || bookmakers.length === 0) {
    return null;
  }

  // A ordem já prioriza bookmakers[0]; percorre até achar um mercado de totals.
  for (const bm of bookmakers) {
    if (!bm || !Array.isArray(bm.markets)) continue;
    const totalsMarket = bm.markets.find((m) => m.key === 'totals');
    if (!totalsMarket || !Array.isArray(totalsMarket.outcomes)) continue;

    const over = totalsMarket.outcomes.find(
      (o) => typeof o.name === 'string' && o.name.toLowerCase() === 'over'
    );
    const under = totalsMarket.outcomes.find(
      (o) => typeof o.name === 'string' && o.name.toLowerCase() === 'under'
    );

    const point =
      typeof over?.point === 'number'
        ? over.point
        : typeof under?.point === 'number'
          ? under.point
          : null;
    const oddOver = typeof over?.price === 'number' ? over.price : null;
    const oddUnder = typeof under?.price === 'number' ? under.price : null;

    if (
      point !== null &&
      Number.isFinite(point) &&
      oddOver !== null &&
      Number.isFinite(oddOver) &&
      oddUnder !== null &&
      Number.isFinite(oddUnder)
    ) {
      return {
        linha_principal: point,
        odd_over: oddOver,
        odd_under: oddUnder,
        bookmaker: bm.key,
        last_update: totalsMarket.last_update ?? bm.last_update ?? null,
      };
    }
  }

  return null;
}

function hasAnyTotalsLine(events: OddsApiEvent[]): boolean {
  return events.some(
    (ev) => extractMainTotalsFromBookmakers(ev.bookmakers) !== null
  );
}

async function fetchSportTotalsOdds(
  apiKey: string,
  sportKey: string,
  allowedKeys: Set<string>
): Promise<{
  events: OddsApiEvent[];
  creditsSpent: number;
  remaining: number | null;
}> {
  if (!allowedKeys.has(sportKey)) {
    return { events: [], creditsSpent: 0, remaining: null };
  }

  const encodedKey = encodeURIComponent(sportKey);
  const encodedApiKey = encodeURIComponent(apiKey);

  // Primary request: strictly markets=totals, regions=eu, bookmakers=pinnacle (1 credit)
  const pinnacleUrl = `${ODDS_API_BASE}/sports/${encodedKey}/odds/?apiKey=${encodedApiKey}&regions=eu&markets=totals&oddsFormat=decimal&bookmakers=pinnacle`;
  const pinnacleRes = await fetchOddsApiJson<OddsApiEvent[]>(
    pinnacleUrl,
    `GET /v4/sports/${sportKey}/odds (pinnacle)`
  );

  let creditsSpent = pinnacleRes.data !== null ? 1 : 0;
  let remaining = pinnacleRes.remaining;
  const pinnacleEvents = Array.isArray(pinnacleRes.data)
    ? pinnacleRes.data
    : [];

  if (pinnacleEvents.length > 0 && hasAnyTotalsLine(pinnacleEvents)) {
    return {
      events: pinnacleEvents,
      creditsSpent,
      remaining,
    };
  }

  // Fallback for minor leagues where Pinnacle has no open totals market: remove bookmakers filter
  const fallbackUrl = `${ODDS_API_BASE}/sports/${encodedKey}/odds/?apiKey=${encodedApiKey}&regions=eu&markets=totals&oddsFormat=decimal`;
  const fallbackRes = await fetchOddsApiJson<OddsApiEvent[]>(
    fallbackUrl,
    `GET /v4/sports/${sportKey}/odds (fallback)`
  );

  if (fallbackRes.data !== null) {
    creditsSpent += 1;
  }
  if (fallbackRes.remaining !== null) {
    remaining = fallbackRes.remaining;
  }

  return {
    events: Array.isArray(fallbackRes.data) ? fallbackRes.data : [],
    creditsSpent,
    remaining,
  };
}

export function matchGameToOddsEvents(
  game: {
    homeName: string;
    awayName: string;
    startTime: string | null;
  },
  events: OddsApiEvent[]
): OddsApiTotalsLine | null {
  if (events.length === 0) return null;

  const gameStartMs = game.startTime ? Date.parse(game.startTime) : NaN;
  const hasValidGameTime = Number.isFinite(gameStartMs);

  let bestScore = 0;
  let bestMatch: OddsApiTotalsLine | null = null;

  for (const ev of events) {
    const evStartMs = ev.commence_time ? Date.parse(ev.commence_time) : NaN;
    const hasValidEvTime = Number.isFinite(evStartMs);

    if (hasValidGameTime && hasValidEvTime) {
      if (Math.abs(evStartMs - gameStartMs) > TWO_HOURS_MS) {
        continue;
      }
    }

    const directHome = computeTeamSimilarity(game.homeName, ev.home_team);
    const directAway = computeTeamSimilarity(game.awayName, ev.away_team);
    const directMin = Math.min(directHome, directAway);
    const directAvg = (directHome + directAway) / 2;

    const swappedHome = computeTeamSimilarity(game.homeName, ev.away_team);
    const swappedAway = computeTeamSimilarity(game.awayName, ev.home_team);
    const swappedMin = Math.min(swappedHome, swappedAway);
    const swappedAvg = (swappedHome + swappedAway) / 2;

    const candidateMin = Math.max(directMin, swappedMin);
    const candidateAvg = directMin >= swappedMin ? directAvg : swappedAvg;

    if (candidateMin < 0.55 || candidateAvg < 0.65) {
      continue;
    }

    const totals = extractMainTotalsFromBookmakers(ev.bookmakers);
    if (!totals) continue;

    if (candidateAvg > bestScore) {
      bestScore = candidateAvg;
      bestMatch = totals;
    }
  }

  return bestMatch;
}

export async function prepareBatchOddsContext(
  hints: BatchGameHint[]
): Promise<BatchOddsContext> {
  const apiKey = getOddsApiKey();
  if (!apiKey) {
    console.info(
      '[TheOddsAPI] THE_ODDS_API_KEY não configurada; coleta seguirá apenas com dados do 365Scores.'
    );
    return {
      enabled: false,
      eventsBySportKey: new Map(),
      sportKeysQueried: [],
      creditsUsedThisBatch: 0,
      lastRemainingCredits: null,
      activeSports: [],
    };
  }

  const { sports, remaining: initialRemaining } =
    await fetchActiveBasketballSports(apiKey);
  if (sports.length === 0) {
    return {
      enabled: true,
      eventsBySportKey: new Map(),
      sportKeysQueried: [],
      creditsUsedThisBatch: 0,
      lastRemainingCredits: initialRemaining,
      activeSports: [],
    };
  }

  const allowedKeys = new Set(sports.map((s) => s.key));
  const targetSportKeys = resolveSportKeysForGames(sports, hints);

  const eventsBySportKey = new Map<string, OddsApiEvent[]>();
  let creditsUsedThisBatch = 0;
  let lastRemainingCredits = initialRemaining;

  for (const sportKey of targetSportKeys) {
    const res = await fetchSportTotalsOdds(apiKey, sportKey, allowedKeys);
    eventsBySportKey.set(sportKey, res.events);
    creditsUsedThisBatch += res.creditsSpent;
    if (res.remaining !== null) {
      lastRemainingCredits = res.remaining;
    }
  }

  return {
    enabled: true,
    eventsBySportKey,
    sportKeysQueried: targetSportKeys,
    creditsUsedThisBatch,
    lastRemainingCredits,
    activeSports: sports,
  };
}

export function findOddsForNormalizedGame(
  ctx: BatchOddsContext,
  game: {
    competitionName: string;
    country: string;
    homeName: string;
    awayName: string;
    startTime: string | null;
  }
): OddsApiTotalsLine | null {
  if (!ctx.enabled || ctx.eventsBySportKey.size === 0) {
    return null;
  }

  const matchInput = {
    homeName: game.homeName,
    awayName: game.awayName,
    startTime: game.startTime,
  };

  // Prioriza o sport_key resolvido para a competição desta partida antes de
  // cair no conjunto global (evita casar com liga errada e gastar créditos à toa).
  const preferredKeys = new Set(
    resolveSportKeysForGames(ctx.activeSports, [
      {
        gameId: 0,
        competitionName: game.competitionName,
        country: game.country,
        homeName: game.homeName,
        awayName: game.awayName,
        startTime: game.startTime,
      },
    ])
  );

  if (preferredKeys.size > 0) {
    const preferredEvents: OddsApiEvent[] = [];
    for (const key of preferredKeys) {
      preferredEvents.push(...(ctx.eventsBySportKey.get(key) ?? []));
    }
    const preferredMatch = matchGameToOddsEvents(
      matchInput,
      preferredEvents
    );
    if (preferredMatch) return preferredMatch;
  }

  const allEvents: OddsApiEvent[] = [];
  for (const events of ctx.eventsBySportKey.values()) {
    allEvents.push(...events);
  }

  return matchGameToOddsEvents(matchInput, allEvents);
}
