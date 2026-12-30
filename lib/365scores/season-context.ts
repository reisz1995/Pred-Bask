import { fetch365Json } from './collector';
import type { NormalizedBasketballGame } from './types';

export type SeasonContextSource =
  | 'standings_365scores'
  | 'standings_media_liga'
  | 'base_historica_liga'
  | 'fonte_externa';

export type SeasonContextType = 'SEASON_STATS' | 'LEAGUE_BASELINE';

export interface TeamSeasonContext {
  nome: string;
  gp: number | null;
  w: number | null;
  l: number | null;
  w_pct: number | null;
  ppg: number;
  pontos_permitidos: number;
  points_allowed_per_game: number;
  saldo_pts_pg: number;
  season: string | null;
  fonte: SeasonContextSource;
}

export interface SnapshotSeasonContext {
  tipo: SeasonContextType;
  team_a: TeamSeasonContext;
  team_b: TeamSeasonContext;
}

interface LeagueBaseline {
  patterns: string[];
  label: string;
  ppg: number;
  points_allowed_per_game: number;
}

/**
 * Base histórica por liga (médias por equipe em pontos marcados/sofridos por jogo)
 * para enriquecer season_context antes de cair em LEAGUE_FALLBACK (80 PPG).
 */
const LEAGUE_HISTORICAL_BASELINES: LeagueBaseline[] = [
  { patterns: ['nba g league', 'g league', 'g-league'], label: 'NBA G League', ppg: 114.2, points_allowed_per_game: 114.2 },
  { patterns: ['wnba'], label: 'WNBA', ppg: 82.4, points_allowed_per_game: 82.4 },
  { patterns: ['summer league'], label: 'NBA Summer League', ppg: 88.5, points_allowed_per_game: 88.5 },
  { patterns: ['nba'], label: 'NBA', ppg: 113.8, points_allowed_per_game: 113.8 },
  { patterns: ['eurocup', 'euro cup'], label: 'Eurocup', ppg: 82.6, points_allowed_per_game: 82.6 },
  { patterns: ['euroleague', 'euroliga'], label: 'EuroLeague', ppg: 82.3, points_allowed_per_game: 82.3 },
  { patterns: ['liga dos campeoes da fiba', 'champions league', 'bcl'], label: 'Basketball Champions League', ppg: 80.5, points_allowed_per_game: 80.5 },
  { patterns: ['copa europeia da fiba', 'fiba europe cup'], label: 'FIBA Europe Cup', ppg: 81.2, points_allowed_per_game: 81.2 },
  { patterns: ['bcla', 'champions league americas'], label: 'BCLA', ppg: 81.4, points_allowed_per_game: 81.4 },
  { patterns: ['nbb'], label: 'NBB', ppg: 80.4, points_allowed_per_game: 80.4 },
  { patterns: ['lbf'], label: 'LBF', ppg: 68.5, points_allowed_per_game: 68.5 },
  { patterns: ['acb', 'liga endesa'], label: 'Liga ACB', ppg: 83.4, points_allowed_per_game: 83.4 },
  { patterns: ['betclic elite', 'lnb pro a', 'lnb'], label: 'LNB', ppg: 82.1, points_allowed_per_game: 82.1 },
  { patterns: ['liga italiana', 'lega a', 'lba', 'serie a'], label: 'LBA Serie A', ppg: 81.6, points_allowed_per_game: 81.6 },
  { patterns: ['bbl'], label: 'BBL', ppg: 83.5, points_allowed_per_game: 83.5 },
  { patterns: ['bsl', 'super ligi'], label: 'BSL', ppg: 83.2, points_allowed_per_game: 83.2 },
  { patterns: ['vtb'], label: 'VTB United League', ppg: 81.8, points_allowed_per_game: 81.8 },
  { patterns: ['aba', 'adriatic', 'liga otp'], label: 'ABA / Liga OTP', ppg: 81.0, points_allowed_per_game: 81.0 },
  { patterns: ['cba'], label: 'CBA', ppg: 103.8, points_allowed_per_game: 103.8 },
  { patterns: ['nbl'], label: 'NBL Australia', ppg: 89.5, points_allowed_per_game: 89.5 },
  { patterns: ['b.league', 'bleague'], label: 'B.League', ppg: 79.8, points_allowed_per_game: 79.8 },
  { patterns: ['kbl'], label: 'KBL', ppg: 80.5, points_allowed_per_game: 80.5 },
  { patterns: ['ncaaw'], label: 'NCAAW', ppg: 67.8, points_allowed_per_game: 67.8 },
  { patterns: ['ncaa'], label: 'NCAAB', ppg: 74.2, points_allowed_per_game: 74.2 },
  { patterns: ['liga nacional'], label: 'Liga Nacional', ppg: 79.5, points_allowed_per_game: 79.5 },
  { patterns: ['uruguaya', 'lub'], label: 'Liga Uruguaya', ppg: 81.0, points_allowed_per_game: 81.0 },
  { patterns: ['bnxt'], label: 'BNXT League', ppg: 81.2, points_allowed_per_game: 81.2 },
  { patterns: ['korisliiga'], label: 'Korisliiga', ppg: 84.0, points_allowed_per_game: 84.0 },
];

type RawObj = Record<string, unknown>;

function asObj(val: unknown): RawObj | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as RawObj)
    : null;
}

function asArr(val: unknown): unknown[] {
  return Array.isArray(val) ? val : [];
}

function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function toFiniteNum(val: unknown): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(',', '.');
    if (!cleaned || cleaned === '-') return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function buildStandingsUrl(competitionId: number): string {
  return `https://webws.365scores.com/web/standings/?appTypeId=5&langId=31&timezoneName=America%2FFortaleza&userCountryId=21&competitions=${competitionId}&live=false`;
}

export async function fetchCompetitionStandings(
  competitionId: number | null | undefined
): Promise<Record<string, unknown> | null> {
  if (!competitionId || !Number.isFinite(competitionId) || competitionId <= 0) {
    return null;
  }
  try {
    return await fetch365Json<Record<string, unknown>>(
      buildStandingsUrl(competitionId),
      { timeoutMs: 4000, maxRetries: 0 }
    );
  } catch {
    return null;
  }
}

export function lookupHistoricalLeagueBaseline(
  competitionName: string,
  country?: string
): { ppg: number; points_allowed_per_game: number; label: string } | null {
  const hay = normalizeText(`${competitionName} ${country ?? ''}`);
  if (!hay) return null;

  for (const entry of LEAGUE_HISTORICAL_BASELINES) {
    if (entry.patterns.some((p) => hay.includes(p))) {
      return {
        ppg: entry.ppg,
        points_allowed_per_game: entry.points_allowed_per_game,
        label: entry.label,
      };
    }
  }
  return null;
}

interface ParsedStandingsRow {
  teamId: number | null;
  teamNameNorm: string;
  gamesPlayed: number;
  wins: number | null;
  losses: number | null;
  winPct: number | null;
  pointsFor: number;
  pointsAgainst: number;
  season: string | null;
}

function extractStandingsRows(
  standingsPayload: Record<string, unknown> | null | undefined
): ParsedStandingsRow[] {
  if (!standingsPayload) return [];
  const tables = asArr(standingsPayload.standings);
  const rows: ParsedStandingsRow[] = [];

  for (const t of tables) {
    const tableObj = asObj(t);
    if (!tableObj) continue;
    const seasonRaw = tableObj.seasonName ?? tableObj.season ?? standingsPayload.seasonName;
    const season =
      typeof seasonRaw === 'string' && seasonRaw.trim() ? seasonRaw.trim() : null;

    for (const r of asArr(tableObj.rows)) {
      const rowObj = asObj(r);
      if (!rowObj) continue;
      const comp = asObj(rowObj.competitor);
      const gp = toFiniteNum(rowObj.gamePlayed ?? rowObj.gamesPlayed);
      const ptsFor = toFiniteNum(rowObj.for ?? rowObj.pointsFor);
      const ptsAgainst = toFiniteNum(rowObj.against ?? rowObj.pointsAgainst);
      if (gp === null || gp <= 0 || ptsFor === null || ptsAgainst === null) {
        continue;
      }

      const winsRaw = toFiniteNum(
        rowObj.gamesWon ?? rowObj.gameWon ?? rowObj.won ?? rowObj.wins
      );
      const lossesRaw = toFiniteNum(
        rowObj.gamesLost ?? rowObj.gameLost ?? rowObj.lost ?? rowObj.losses
      );
      const wins = winsRaw !== null ? Math.round(winsRaw) : null;
      const losses = lossesRaw !== null ? Math.round(lossesRaw) : null;
      const rawPct = toFiniteNum(rowObj.pct ?? rowObj.winPercentage ?? rowObj.winPct);
      const winPct =
        rawPct !== null
          ? round3(rawPct > 1 ? rawPct / 100 : rawPct)
          : wins !== null && gp > 0
            ? round3(wins / gp)
            : null;

      rows.push({
        teamId: toFiniteNum(comp?.id),
        teamNameNorm: normalizeText(String(comp?.name ?? '')),
        gamesPlayed: gp,
        wins,
        losses,
        winPct,
        pointsFor: ptsFor,
        pointsAgainst: ptsAgainst,
        season,
      });
    }
  }

  return rows;
}

function findTeamStanding(
  rows: ParsedStandingsRow[],
  teamId: number,
  teamName: string
): ParsedStandingsRow | null {
  if (rows.length === 0) return null;
  const byId = rows.find((r) => r.teamId !== null && r.teamId === teamId);
  if (byId) return byId;

  const targetNorm = normalizeText(teamName);
  if (!targetNorm) return null;
  const exact = rows.find((r) => r.teamNameNorm === targetNorm);
  if (exact) return exact;

  return (
    rows.find(
      (r) =>
        r.teamNameNorm.length >= 4 &&
        (r.teamNameNorm.includes(targetNorm) || targetNorm.includes(r.teamNameNorm))
    ) ?? null
  );
}

function computeStandingsLeagueAvg(
  rows: ParsedStandingsRow[]
): { ppg: number; points_allowed_per_game: number; season: string | null } | null {
  if (rows.length === 0) return null;
  let totalGp = 0;
  let totalFor = 0;
  let totalAgainst = 0;
  let season: string | null = null;

  for (const r of rows) {
    totalGp += r.gamesPlayed;
    totalFor += r.pointsFor;
    totalAgainst += r.pointsAgainst;
    if (!season && r.season) season = r.season;
  }

  if (totalGp <= 0) return null;
  return {
    ppg: round1(totalFor / totalGp),
    points_allowed_per_game: round1(totalAgainst / totalGp),
    season,
  };
}

function buildTeamContext(
  nome: string,
  ppg: number,
  pa: number,
  fonte: SeasonContextSource,
  extras?: {
    gp?: number | null;
    w?: number | null;
    l?: number | null;
    w_pct?: number | null;
    season?: string | null;
  }
): TeamSeasonContext {
  const cleanPpg = round1(ppg);
  const cleanPa = round1(pa);
  return {
    nome,
    gp: extras?.gp ?? null,
    w: extras?.w ?? null,
    l: extras?.l ?? null,
    w_pct: extras?.w_pct ?? null,
    ppg: cleanPpg,
    pontos_permitidos: cleanPa,
    points_allowed_per_game: cleanPa,
    saldo_pts_pg: round1(cleanPpg - cleanPa),
    season: extras?.season ?? null,
    fonte,
  };
}

function deriveContextType(
  teamA: TeamSeasonContext,
  teamB: TeamSeasonContext
): SeasonContextType {
  const realA = teamA.fonte === 'standings_365scores' || teamA.fonte === 'fonte_externa';
  const realB = teamB.fonte === 'standings_365scores' || teamB.fonte === 'fonte_externa';
  return realA && realB ? 'SEASON_STATS' : 'LEAGUE_BASELINE';
}

/**
 * Constrói season_context no formato limpo { tipo, team_a, team_b } com 3 níveis:
 * 1. Médias reais e campanha (w/l/w_pct) da equipe em /web/standings/.
 * 2. Média real da competição calculada sobre a tabela do /web/standings/.
 * 3. Base histórica da liga (Eurocup, EuroLeague, NBA, NBB, NCAA, etc.).
 */
export function resolveSeasonContext(
  normalized: NormalizedBasketballGame,
  standingsPayload?: Record<string, unknown> | null
): SnapshotSeasonContext | null {
  const rows = extractStandingsRows(standingsPayload);
  const standingsAvg = computeStandingsLeagueAvg(rows);
  const historical = lookupHistoricalLeagueBaseline(
    normalized.competition_name,
    normalized.country
  );

  const resolveTeam = (teamId: number, teamName: string): TeamSeasonContext | null => {
    const row = findTeamStanding(rows, teamId, teamName);
    if (row && row.gamesPlayed > 0 && row.pointsFor > 0 && row.pointsAgainst > 0) {
      return buildTeamContext(
        teamName,
        row.pointsFor / row.gamesPlayed,
        row.pointsAgainst / row.gamesPlayed,
        'standings_365scores',
        {
          gp: Math.round(row.gamesPlayed),
          w: row.wins,
          l: row.losses,
          w_pct: row.winPct,
          season: row.season,
        }
      );
    }

    if (standingsAvg && standingsAvg.ppg > 0 && standingsAvg.points_allowed_per_game > 0) {
      return buildTeamContext(
        teamName,
        standingsAvg.ppg,
        standingsAvg.points_allowed_per_game,
        'standings_media_liga',
        { season: standingsAvg.season }
      );
    }

    if (historical) {
      return buildTeamContext(
        teamName,
        historical.ppg,
        historical.points_allowed_per_game,
        'base_historica_liga'
      );
    }

    return null;
  };

  const team_a = resolveTeam(normalized.home_team.id, normalized.home_team.name);
  const team_b = resolveTeam(normalized.away_team.id, normalized.away_team.name);

  if (!team_a || !team_b) {
    return null;
  }

  return {
    tipo: deriveContextType(team_a, team_b),
    team_a,
    team_b,
  };
}

/**
 * Sanitiza/enriquece season_context aceitando tanto o formato limpo { tipo, team_a, team_b }
 * quanto formatos legados (equipe_a/equipe_b ou chaves pelo nome do time).
 */
export function sanitizeOrEnrichSeasonContext(
  rawSeasonContext: unknown,
  competitionName: string,
  homeName: string,
  awayName: string,
  country?: string
): SnapshotSeasonContext | null {
  const historical = lookupHistoricalLeagueBaseline(competitionName, country);
  const obj = asObj(rawSeasonContext);

  const readTeamEntry = (
    primaryKeys: string[],
    fallbackName: string
  ): TeamSeasonContext | null => {
    let rawEntry: RawObj | null = null;
    for (const key of primaryKeys) {
      const candidate = asObj(obj?.[key]);
      if (candidate) {
        rawEntry = candidate;
        break;
      }
    }

    const ppg = toFiniteNum(rawEntry?.ppg);
    const pa = toFiniteNum(
      rawEntry?.points_allowed_per_game ?? rawEntry?.pontos_permitidos
    );
    const gpRaw = toFiniteNum(
      rawEntry?.gp ?? rawEntry?.jogos_disputados ?? rawEntry?.games_played
    );
    const gp = gpRaw !== null ? Math.round(gpRaw) : null;
    const wRaw = toFiniteNum(rawEntry?.w ?? rawEntry?.wins);
    const lRaw = toFiniteNum(rawEntry?.l ?? rawEntry?.losses);
    const w = wRaw !== null ? Math.round(wRaw) : null;
    const l = lRaw !== null ? Math.round(lRaw) : null;
    const rawWPct = toFiniteNum(rawEntry?.w_pct ?? rawEntry?.win_pct);
    const w_pct =
      rawWPct !== null
        ? round3(rawWPct > 1 ? rawWPct / 100 : rawWPct)
        : w !== null && gp !== null && gp > 0
          ? round3(w / gp)
          : null;
    const seasonRaw = rawEntry?.season;
    const season =
      typeof seasonRaw === 'string' && seasonRaw.trim() ? seasonRaw.trim() : null;
    const nomeRaw = rawEntry?.nome ?? rawEntry?.team_name;
    const nome =
      typeof nomeRaw === 'string' && nomeRaw.trim() ? nomeRaw.trim() : fallbackName;

    if (ppg !== null && ppg > 0 && pa !== null && pa > 0) {
      const rawFonte = String(rawEntry?.fonte ?? rawEntry?.source ?? '');
      const fonte: SeasonContextSource =
        rawFonte === 'standings_365scores' ||
        rawFonte === 'standings_media_liga' ||
        rawFonte === 'base_historica_liga'
          ? rawFonte
          : 'fonte_externa';
      return buildTeamContext(nome, ppg, pa, fonte, { gp, w, l, w_pct, season });
    }

    if (historical) {
      return buildTeamContext(
        fallbackName,
        ppg !== null && ppg > 0 ? ppg : historical.ppg,
        pa !== null && pa > 0 ? pa : historical.points_allowed_per_game,
        'base_historica_liga',
        { gp, w, l, w_pct, season }
      );
    }

    return null;
  };

  const team_a = readTeamEntry(['team_a', 'equipe_a', homeName, 'home'], homeName);
  const team_b = readTeamEntry(['team_b', 'equipe_b', awayName, 'away'], awayName);

  if (!team_a || !team_b) {
    return null;
  }

  return {
    tipo: deriveContextType(team_a, team_b),
    team_a,
    team_b,
  };
}
