import type { NormalizedBasketballGame } from './types';
import {
  normalizeDataHoraISO,
  sanitizeAndValidateSnapshot,
} from './sanitizer';
import {
  resolveSeasonContext,
  type SnapshotSeasonContext,
} from './season-context';

export interface SnapshotMetadados {
  partida: string;
  data_hora: string;
  liga: string;
  competicao: string;
  duracao_real_quarto: number;
  ppg_padrao_liga: number;
}

export interface SnapshotAltLinha {
  linha: number;
  over: number;
  under: number;
}

export interface SnapshotMercadoOdds {
  linha_total_principal: number | null;
  odd_over_principal: number | null;
  odd_under_principal: number | null;
  spread_live: number | null;
  handicap_favorito: string | null;
  linhas_alternativas_total: SnapshotAltLinha[];
}

export interface SnapshotQuarterPair {
  home: number | null;
  away: number | null;
}

export interface SnapshotPontosPorQuarto {
  q1: SnapshotQuarterPair;
  q2: SnapshotQuarterPair;
  q3: SnapshotQuarterPair;
  q4: SnapshotQuarterPair;
  ot?: SnapshotQuarterPair;
}

export interface SnapshotPayload {
  tempo_restante_segundos: number;
  tempo_restante_min: number;
  tempo_decorrido_q4_min: number;
  posse_de_bola: string | null;
  placar: Record<string, number | null>;
  pontos_por_quarto: SnapshotPontosPorQuarto;
  parcial_q4: Record<string, number | null>;
  mercado_odds: SnapshotMercadoOdds;
  estatisticas_boxscore: {
    fg: Record<string, string>;
    '3fg': Record<string, string>;
    ft: Record<string, string>;
    rebotes: Record<string, number | null>;
    rebotes_ofensivos: Record<string, number | null>;
    rebotes_defensivos: Record<string, number | null>;
    assistencias: Record<string, number | null>;
    turnovers: Record<string, number | null>;
    steals: Record<string, number | null>;
    blocks: Record<string, number | null>;
    personal_fouls: Record<string, number | null>;
    bonus?: Record<string, boolean>;
    pontos_segunda_chance?: Record<string, number | null>;
    pontos_no_garrafao?: Record<string, number | null>;
    pontos_contra_ataque?: Record<string, number | null>;
    pontos_pos_turnovers?: Record<string, number | null>;
    maior_vantagem_pts?: Record<string, number | null>;
    faltas_tecnicas?: Record<string, number | null>;
    faltas_flagrantes?: Record<string, number | null>;
  };
  estatisticas_quarto_4?: {
    fg: Record<string, string>;
    '2pt': Record<string, string>;
    '3fg': Record<string, string>;
    ft: Record<string, string>;
    rebotes: Record<string, number>;
    rebotes_ofensivos: Record<string, number>;
    rebotes_defensivos: Record<string, number>;
    assistencias: Record<string, number>;
    steals: Record<string, number>;
    blocks: Record<string, number>;
    turnovers: Record<string, number>;
    personal_fouls: Record<string, number>;
    team_fouls_q4?: Record<string, number>;
    tempos_limite: Record<string, number>;
    pontos_segunda_chance?: Record<string, number | null>;
    pontos_no_garrafao?: Record<string, number | null>;
    pontos_contra_ataque?: Record<string, number | null>;
    pontos_pos_turnovers?: Record<string, number | null>;
    maior_vantagem_pts?: Record<string, number | null>;
    faltas_tecnicas?: Record<string, number | null>;
    faltas_flagrantes?: Record<string, number | null>;
  };
  contexto_adicional?: {
    probabilidade_vitoria?: Record<string, string>;
    corrida_ativa?: string | null;
    maior_vantagem?: Record<string, string>;
    trocas_de_lideranca?: number;
  };
}

export interface PregameAnchors {
  linha_total_pregame?: number | null;
  spread_pregame?: number | null;
}

export interface SnapshotDocument {
  metadados: SnapshotMetadados;
  linha_total_pregame: number | null;
  spread_pregame: number | null;
  snapshot_1_inicio_q4?: SnapshotPayload;
  snapshot_2_meio_q4: SnapshotPayload;
  season_context: SnapshotSeasonContext | null;
}

/** Capturas manuais feitas durante o 4º quarto. */
export interface RecordedSnapshots {
  snapshot_1_inicio_q4?: SnapshotPayload;
  snapshot_2_meio_q4?: SnapshotPayload;
}

type RawObj = Record<string, unknown>;

function asObj(val: unknown): RawObj | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as RawObj)
    : null;
}

function asArr(val: unknown): unknown[] {
  return Array.isArray(val) ? val : [];
}

function toNum(val: unknown): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(',', '.');
    if (!cleaned || cleaned === '-') return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function formatPct(made: number | null, att: number | null): string {
  // Dado ausente não é o mesmo que "0 tentativas": preserve a distinção.
  if (made === null || att === null) return '—';
  const pct = att > 0 ? ((made / att) * 100).toFixed(1).replace(/\.0$/, '') : '0';
  return `${made}/${att} (${pct}%)`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function inferLeagueCode(competitionName: string): string {
  const clean = competitionName
    .replace(/^[^,]+,\s*/, '')
    .trim();
  return clean || competitionName;
}

/** Média de pontos por equipe (PPG por time) conforme a liga. */
function inferLeaguePpg(competitionName: string): number {
  const low = competitionName.toLowerCase();
  if (low.includes('wnba')) return 82;
  if (low.includes('g league') || low.includes('g-league')) return 113;
  if (low.includes('nba')) return 112;
  if (low.includes('euroleague') || low.includes('euroliga') || low.includes('eurocup')) return 82;
  if (low.includes('nbb')) return 80;
  if (low.includes('cba')) return 104;
  if (low.includes('ncaa')) return 73;
  return 80;
}

function parseClockSeconds(clock: string | null, fallbackSec: number): number {
  if (!clock) return fallbackSec;
  const trimmed = clock.trim();
  const mmss = trimmed.match(/^(\d+):(\d{2})(?:\.\d+)?$/);
  if (mmss) {
    return Math.max(0, parseInt(mmss[1], 10) * 60 + parseInt(mmss[2], 10));
  }
  const decSec = trimmed.match(/^(\d+\.\d+)$/);
  if (decSec) {
    return Math.max(0, Math.round(parseFloat(decSec[1])));
  }
  return fallbackSec;
}

function computeClockMetrics(
  normalized: NormalizedBasketballGame,
  quarterDurationMin: number
): { quarto: number; tempo_restante_segundos: number } {
  const qSec = quarterDurationMin * 60;
  const hs = normalized.home_team.quarter_scores;
  const hasOtScore =
    normalized.home_team.quarter_scores.OT !== null ||
    normalized.away_team.quarter_scores.OT !== null;

  if (normalized.status === 'scheduled') {
    return {
      quarto: 1,
      tempo_restante_segundos: qSec,
    };
  }

  if (normalized.status === 'finished') {
    return {
      quarto: hasOtScore ? 5 : 4,
      tempo_restante_segundos: 0,
    };
  }

  const completedQuarters =
    hs.OT !== null
      ? 4
      : hs.Q4 !== null
        ? 3
        : hs.Q3 !== null
          ? 2
          : hs.Q2 !== null
            ? 1
            : 0;

  let quarto = completedQuarters + 1;
  const stageLow = (normalized.current_stage ?? '').toLowerCase();
  const otMatch = stageLow.match(/(\d+)\s*(?:ot|prorrog|overtime)/);
  if (otMatch) {
    quarto = 4 + Math.max(1, parseInt(otMatch[1], 10));
  } else if (
    stageLow.includes('ot') ||
    stageLow.includes('prorrog') ||
    stageLow.includes('overtime') ||
    stageLow.includes('extra') ||
    hasOtScore
  ) {
    quarto = 5;
  } else if (stageLow.includes('intervalo') || stageLow.includes('halftime')) {
    return {
      quarto: 2,
      tempo_restante_segundos: 0,
    };
  } else if (stageLow.includes('1') || stageLow.includes('q1')) {
    quarto = 1;
  } else if (stageLow.includes('2') || stageLow.includes('q2')) {
    quarto = 2;
  } else if (stageLow.includes('3') || stageLow.includes('q3')) {
    quarto = 3;
  } else if (stageLow.includes('4') || stageLow.includes('q4')) {
    quarto = 4;
  }

  const defaultRemaining = quarto >= 5 ? 5 * 60 : qSec;
  const tempo_restante_segundos = parseClockSeconds(
    normalized.clock,
    defaultRemaining
  );

  return {
    quarto,
    tempo_restante_segundos,
  };
}

function formatSpreadNumber(val: number): string {
  const rounded = Math.round(val * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function buildHandicapFavorito(
  homeName: string,
  awayName: string,
  homeSpread: number | null
): string | null {
  if (homeSpread === null || !Number.isFinite(homeSpread) || homeSpread === 0) {
    return null;
  }
  const favTeam = homeSpread < 0 ? homeName : awayName;
  const absVal = formatSpreadNumber(Math.abs(homeSpread));
  return `${favTeam} -${absVal}`;
}

function extractSignedNumber(text: string): number | null {
  const m = text.match(/([+-]?\d+(?:[.,]\d+)?)/);
  if (!m) return null;
  const parsed = parseFloat(m[1].replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

function matchesTeamLabel(text: string, fullName: string, shortName: string): boolean {
  const low = text.toLowerCase();
  const fullLow = fullName.toLowerCase().trim();
  const shortLow = shortName.toLowerCase().trim();
  if (fullLow.length >= 3 && low.includes(fullLow)) return true;
  if (shortLow.length >= 2 && low.includes(shortLow)) return true;
  const tokens = fullLow.split(/\s+/).filter((t) => t.length >= 4);
  return tokens.some((t) => low.includes(t));
}

function extractSpreadAnd4Q(
  normalized: NormalizedBasketballGame,
  rawPayload?: Record<string, unknown> | null
): {
  spread_live: number | null;
  handicap_favorito: string | null;
  linhas_4q_total: number[];
  probabilidade_vitoria?: Record<string, string>;
} {
  const rawGame = asObj(rawPayload?.game) ?? asObj(rawPayload);
  let spread_live: number | null = null;
  const q4Lines = new Set<number>();
  let probabilidade_vitoria: Record<string, string> | undefined;

  if (!rawGame) {
    return { spread_live: null, handicap_favorito: null, linhas_4q_total: [] };
  }

  const homeName = normalized.home_team.name;
  const awayName = normalized.away_team.name;
  const homeShort = normalized.home_team.short_name;
  const awayShort = normalized.away_team.short_name;
  const rawGameId = Number(rawGame.id);

  const marketContainers = [
    ...asArr(rawGame.betsLines),
    ...asArr(rawPayload?.betsLines),
    ...asArr(rawPayload?.lines),
    ...asArr(rawGame.bestOdds),
    ...asArr(rawGame.liveOdds),
    ...asArr(rawGame.mainOdds),
    ...asArr(rawGame.odds),
    ...asArr(rawGame.allOdds),
  ];

  const marketLines: RawObj[] = [];
  for (const item of marketContainers) {
    const obj = asObj(item);
    if (!obj) continue;
    const nested = asArr(obj.lines ?? obj.markets);
    if (nested.length > 0) {
      for (const sub of nested) {
        const subObj = asObj(sub);
        if (subObj) marketLines.push(subObj);
      }
    } else {
      marketLines.push(obj);
    }
  }

  const spreadCandidates: Array<{
    homeSpread: number;
    isMain: boolean;
    oddsDiff: number;
  }> = [];

  for (const obj of marketLines) {
    if (
      Number.isFinite(rawGameId) &&
      obj.gameId !== undefined &&
      Number(obj.gameId) !== rawGameId
    ) {
      continue;
    }

    const lt = asObj(obj.lineType);
    const ltName = String(lt?.name ?? obj.lineTypeName ?? obj.name ?? '').toLowerCase();
    const ltId = Number(obj.lineTypeId ?? lt?.id ?? 0);

    const isQuarterOrProp =
      ltName.includes('quarto') ||
      ltName.includes('quarter') ||
      ltName.includes('1q') ||
      ltName.includes('2q') ||
      ltName.includes('3q') ||
      ltName.includes('4q') ||
      ltName.includes('jogador') ||
      ltName.includes('player');

    if (
      !isQuarterOrProp &&
      (ltName.includes('spread') || ltName.includes('handicap') || ltId === 35)
    ) {
      const options = asArr(obj.options);
      let homeSpreadFromOpt: number | null = null;
      let awaySpreadFromOpt: number | null = null;
      let homeRate: number | null = null;
      let awayRate: number | null = null;

      for (const optRaw of options) {
        const opt = asObj(optRaw);
        if (!opt) continue;
        const optNum = Number(opt.num);
        const optName = String(opt.name ?? opt.shortName ?? '');
        const optVal =
          toNum(opt.lead ?? opt.handicap ?? opt.line) ??
          extractSignedNumber(optName);
        const rateObj = asObj(opt.rate);
        const rate = toNum(rateObj?.decimal ?? opt.rate ?? opt.decimalRate ?? opt.odds);

        if (optNum === 1 || matchesTeamLabel(optName, homeName, homeShort)) {
          if (optVal !== null) homeSpreadFromOpt = optVal;
          if (rate !== null) homeRate = rate;
        } else if (optNum === 2 || matchesTeamLabel(optName, awayName, awayShort)) {
          if (optVal !== null) awaySpreadFromOpt = optVal;
          if (rate !== null) awayRate = rate;
        }
      }

      let candidateSpread: number | null = null;
      if (homeSpreadFromOpt !== null) {
        candidateSpread = homeSpreadFromOpt;
      } else if (awaySpreadFromOpt !== null) {
        candidateSpread = awaySpreadFromOpt === 0 ? 0 : -awaySpreadFromOpt;
      } else {
        const internalVal = toNum(
          obj.internalOptionValue ?? obj.internalOption ?? obj.line ?? obj.handicap
        );
        if (internalVal !== null) {
          candidateSpread = internalVal;
        }
      }

      if (candidateSpread !== null) {
        const oddsDiff =
          homeRate !== null && awayRate !== null
            ? Math.abs(homeRate - awayRate)
            : Number.POSITIVE_INFINITY;
        spreadCandidates.push({
          homeSpread: candidateSpread,
          isMain: Boolean(obj.isMain ?? obj.isDefault),
          oddsDiff,
        });
      }
    }

    if (
      (ltName.includes('4') || ltName.includes('q4') || ltName.includes('quarto')) &&
      ltName.includes('total')
    ) {
      const val = toNum(obj.internalOptionValue ?? obj.internalOption ?? obj.line);
      if (val !== null) q4Lines.add(val);
    }
  }

  if (spreadCandidates.length > 0) {
    const mainCandidate =
      spreadCandidates.find((c) => c.isMain) ??
      spreadCandidates.reduce((best, curr) =>
        curr.oddsDiff < best.oddsDiff ? curr : best
      );
    spread_live = mainCandidate.homeSpread;
  }

  if (spread_live === null && typeof rawGame.spread === 'string' && rawGame.spread.trim()) {
    const rawStr = rawGame.spread.trim();
    const num = extractSignedNumber(rawStr);
    if (num !== null) {
      const isAwayMentioned = matchesTeamLabel(rawStr, awayName, awayShort);
      const isHomeMentioned = matchesTeamLabel(rawStr, homeName, homeShort);
      if (isAwayMentioned && !isHomeMentioned) {
        // String nomeia o visitante (ex.: "Heat -3.5" -> home é +3.5)
        spread_live = num === 0 ? 0 : -num;
      } else {
        spread_live = num;
      }
    }
  }

  const handicap_favorito = buildHandicapFavorito(homeName, awayName, spread_live);

  // Extract win probability if promotedPredictions has moneyline / winner votes
  const preds = asObj(rawGame.promotedPredictions);
  const predArr = asArr(preds?.predictions);
  for (const p of predArr) {
    const pObj = asObj(p);
    const votes = asArr(pObj?.options);
    if (votes.length === 2) {
      const v0 = toNum(asObj(votes[0])?.percentage ?? asObj(votes[0])?.votePercentage);
      const v1 = toNum(asObj(votes[1])?.percentage ?? asObj(votes[1])?.votePercentage);
      if (v0 !== null && v1 !== null) {
        probabilidade_vitoria = {
          [homeName]: `${Math.round(v0)}%`,
          [awayName]: `${Math.round(v1)}%`,
        };
      }
    }
  }

  return {
    spread_live,
    handicap_favorito,
    linhas_4q_total: Array.from(q4Lines).sort((a, b) => a - b),
    probabilidade_vitoria,
  };
}

function extractFeedBonus(
  normalized: NormalizedBasketballGame,
  rawPayload?: Record<string, unknown> | null
): Record<string, boolean> | undefined {
  const rawGame = asObj(rawPayload?.game) ?? asObj(rawPayload);
  if (!rawGame) return undefined;

  const homeComp = asObj(rawGame.homeCompetitor);
  const awayComp = asObj(rawGame.awayCompetitor);
  const readBonus = (comp: RawObj | null): boolean | null => {
    if (!comp) return null;
    if (typeof comp.bonus === 'boolean') return comp.bonus;
    if (typeof comp.inBonus === 'boolean') return comp.inBonus;
    if (typeof comp.isInBonus === 'boolean') return comp.isInBonus;
    if (typeof comp.hasBonus === 'boolean') return comp.hasBonus;
    return null;
  };

  const homeBonus = readBonus(homeComp);
  const awayBonus = readBonus(awayComp);
  if (homeBonus !== null && awayBonus !== null) {
    return {
      [normalized.home_team.name]: homeBonus,
      [normalized.away_team.name]: awayBonus,
    };
  }
  return undefined;
}

function analyzePlayByPlay(
  normalized: NormalizedBasketballGame,
  pbpPayload: Record<string, unknown> | null
): {
  posse_de_bola?: string | null;
  bonus_q4?: Record<string, boolean>;
  estatisticas_quarto_4?: SnapshotPayload['estatisticas_quarto_4'];
  contexto_adicional?: SnapshotPayload['contexto_adicional'];
} {
  if (!pbpPayload) return {};
  const messages = asArr(pbpPayload.Messages);
  if (messages.length === 0) return {};

  const homeName = normalized.home_team.name;
  const awayName = normalized.away_team.name;

  // Chronological order (365Scores returns newest first)
  const chrono = [...messages].reverse();

  let leadChanges = 0;
  let prevLeader: 0 | 1 | 2 = 0;
  let maxHomeLead = 0;
  let maxHomeLeadMeta = '';
  let maxAwayLead = 0;
  let maxAwayLeadMeta = '';

  const q4 = {
    home: { fgm: 0, fga: 0, p2m: 0, p2a: 0, p3m: 0, p3a: 0, ftm: 0, fta: 0, reb: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, to: 0, pf: 0, to_time: 0 },
    away: { fgm: 0, fga: 0, p2m: 0, p2a: 0, p3m: 0, p3a: 0, ftm: 0, fta: 0, reb: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, to: 0, pf: 0, to_time: 0 },
  };
  let hasQ4Events = false;

  for (const mRaw of chrono) {
    const m = asObj(mRaw);
    if (!m) continue;

    const scoreArr = asArr(m.Score);
    const period = String(m.Period ?? '');
    const timeline = String(m.Timeline ?? '');

    if (scoreArr.length >= 2) {
      const hScore = Number(scoreArr[0]);
      const aScore = Number(scoreArr[1]);
      if (Number.isFinite(hScore) && Number.isFinite(aScore)) {
        const diff = hScore - aScore;
        const leader: 0 | 1 | 2 = diff > 0 ? 1 : diff < 0 ? 2 : 0;
        if (leader !== 0 && prevLeader !== 0 && leader !== prevLeader) {
          leadChanges++;
        }
        if (leader !== 0) prevLeader = leader;

        if (diff > maxHomeLead) {
          maxHomeLead = diff;
          maxHomeLeadMeta = `+${diff} (${timeline} Q${period || '?'})`;
        }
        if (-diff > maxAwayLead) {
          maxAwayLead = -diff;
          maxAwayLeadMeta = `+${-diff} (${timeline} Q${period || '?'})`;
        }
      }
    }

    if (period === '4') {
      hasQ4Events = true;
      const side = Number(m.CompetitorNum) === 1 ? 'home' : Number(m.CompetitorNum) === 2 ? 'away' : null;
      const typeName = String(m.TypeName ?? '').toLowerCase();
      const comment = String(m.Comment ?? '').toLowerCase();

      if (side) {
        const t = q4[side];
        if (typeName.includes('two point made')) {
          t.p2m++;
          t.p2a++;
          t.fgm++;
          t.fga++;
        } else if (typeName.includes('two point miss')) {
          t.p2a++;
          t.fga++;
        } else if (typeName.includes('three point made')) {
          t.p3m++;
          t.p3a++;
          t.fgm++;
          t.fga++;
        } else if (typeName.includes('three point miss')) {
          t.p3a++;
          t.fga++;
        } else if (typeName.includes('free throw made')) {
          t.ftm++;
          t.fta++;
        } else if (typeName.includes('free throw miss')) {
          t.fta++;
        } else if (typeName === 'rebound') {
          t.reb++;
          if (comment.includes('ofensiv')) t.oreb++;
          else t.dreb++;
        } else if (typeName === 'turnover') {
          t.to++;
        } else if (typeName.includes('foul')) {
          t.pf++;
        } else if (typeName.includes('timeout')) {
          t.to_time++;
        }

        if (comment.includes('assistência') || comment.includes('assistencia')) {
          t.ast++;
        }
        if (comment.includes('roubo') || typeName === 'steal') {
          const otherSide = side === 'home' ? 'away' : 'home';
          if (typeName === 'turnover') {
            q4[otherSide].stl++;
          } else {
            t.stl++;
          }
        }
        if (comment.includes('bloqueio') || comment.includes('toco') || typeName === 'block') {
          const otherSide = side === 'home' ? 'away' : 'home';
          if (typeName.includes('miss')) {
            q4[otherSide].blk++;
          } else {
            t.blk++;
          }
        }
      }
    }
  }

  // Last possession
  const latestWithTeam = asObj(
    messages.find((m) => {
      const obj = asObj(m);
      return obj && (Number(obj.CompetitorNum) === 1 || Number(obj.CompetitorNum) === 2);
    })
  );
  const posse_de_bola = latestWithTeam
    ? Number(latestWithTeam.CompetitorNum) === 1
      ? homeName
      : awayName
    : null;

  // Recent scoring run
  const scoringMsgs = messages.filter((m) => {
    const tn = String(asObj(m)?.TypeName ?? '').toLowerCase();
    return tn.includes('made');
  });
  let corrida_ativa: string | null = null;
  if (scoringMsgs.length >= 3) {
    const newest = asObj(scoringMsgs[0]);
    const oldest = asObj(scoringMsgs[Math.min(6, scoringMsgs.length - 1)]);
    const sNew = asArr(newest?.Score).map(Number);
    const sOld = asArr(oldest?.Score).map(Number);
    if (sNew.length >= 2 && sOld.length >= 2) {
      const dh = sNew[0] - sOld[0];
      const da = sNew[1] - sOld[1];
      if (dh > da && dh >= 5) {
        corrida_ativa = `${homeName} ${dh}-${da} recente`;
      } else if (da > dh && da >= 5) {
        corrida_ativa = `${awayName} ${da}-${dh} recente`;
      }
    }
  }

  const maior_vantagem: Record<string, string> = {};
  if (maxHomeLead > 0) maior_vantagem[homeName] = maxHomeLeadMeta;
  if (maxAwayLead > 0) maior_vantagem[awayName] = maxAwayLeadMeta;

  const bonusThreshold = normalized.competition_name.toLowerCase().includes('ncaa') ? 7 : 5;
  const bonus_q4 = hasQ4Events
    ? {
        [homeName]: q4.away.pf >= bonusThreshold,
        [awayName]: q4.home.pf >= bonusThreshold,
      }
    : undefined;

  const estatisticas_quarto_4: SnapshotPayload['estatisticas_quarto_4'] = hasQ4Events
    ? {
        fg: {
          [homeName]: formatPct(q4.home.fgm, q4.home.fga),
          [awayName]: formatPct(q4.away.fgm, q4.away.fga),
        },
        '2pt': {
          [homeName]: formatPct(q4.home.p2m, q4.home.p2a),
          [awayName]: formatPct(q4.away.p2m, q4.away.p2a),
        },
        '3fg': {
          [homeName]: formatPct(q4.home.p3m, q4.home.p3a),
          [awayName]: formatPct(q4.away.p3m, q4.away.p3a),
        },
        ft: {
          [homeName]: formatPct(q4.home.ftm, q4.home.fta),
          [awayName]: formatPct(q4.away.ftm, q4.away.fta),
        },
        rebotes: {
          [homeName]: q4.home.reb,
          [awayName]: q4.away.reb,
        },
        rebotes_ofensivos: {
          [homeName]: q4.home.oreb,
          [awayName]: q4.away.oreb,
        },
        rebotes_defensivos: {
          [homeName]: q4.home.dreb,
          [awayName]: q4.away.dreb,
        },
        assistencias: {
          [homeName]: q4.home.ast,
          [awayName]: q4.away.ast,
        },
        steals: {
          [homeName]: q4.home.stl,
          [awayName]: q4.away.stl,
        },
        blocks: {
          [homeName]: q4.home.blk,
          [awayName]: q4.away.blk,
        },
        turnovers: {
          [homeName]: q4.home.to,
          [awayName]: q4.away.to,
        },
        personal_fouls: {
          [homeName]: q4.home.pf,
          [awayName]: q4.away.pf,
        },
        team_fouls_q4: {
          [homeName]: q4.home.pf,
          [awayName]: q4.away.pf,
        },
        tempos_limite: {
          [homeName]: q4.home.to_time,
          [awayName]: q4.away.to_time,
        },
      }
    : undefined;

  return {
    posse_de_bola,
    bonus_q4,
    estatisticas_quarto_4,
    contexto_adicional: {
      corrida_ativa,
      maior_vantagem: Object.keys(maior_vantagem).length > 0 ? maior_vantagem : undefined,
      trocas_de_lideranca: leadChanges,
    },
  };
}

function parseSplitInt(rawVal: unknown): { made: number; att: number } | null {
  if (typeof rawVal !== 'string') return null;
  const cleaned = rawVal.replace(/\([^)]*\)/g, '').trim();
  const match = cleaned.match(/(\d+)\s*[\/\-]\s*(\d+)/);
  if (!match) return null;
  return {
    made: parseInt(match[1], 10),
    att: parseInt(match[2], 10),
  };
}

function optionalPair(
  homeName: string,
  awayName: string,
  hVal: number | null | undefined,
  aVal: number | null | undefined
): Record<string, number | null> | undefined {
  const h = typeof hVal === 'number' && Number.isFinite(hVal) ? hVal : null;
  const a = typeof aVal === 'number' && Number.isFinite(aVal) ? aVal : null;
  if (h === null && a === null) return undefined;
  return { [homeName]: h, [awayName]: a };
}

function extractQ4StatsFromGameStats(
  normalized: NormalizedBasketballGame,
  rawPayload?: Record<string, unknown> | null
): {
  extras: {
    pontos_segunda_chance?: Record<string, number | null>;
    pontos_no_garrafao?: Record<string, number | null>;
    pontos_contra_ataque?: Record<string, number | null>;
    pontos_pos_turnovers?: Record<string, number | null>;
    maior_vantagem_pts?: Record<string, number | null>;
    faltas_tecnicas?: Record<string, number | null>;
    faltas_flagrantes?: Record<string, number | null>;
  };
  fullQ4: SnapshotPayload['estatisticas_quarto_4'] | undefined;
} {
  const rawGame = asObj(rawPayload?.game) ?? asObj(rawPayload);
  const q4List = asArr(rawGame?.q4Statistics ?? rawPayload?.q4Statistics);
  if (q4List.length === 0) {
    return { extras: {}, fullQ4: undefined };
  }

  const homeId = normalized.home_team.id;
  const awayId = normalized.away_team.id;
  const homeName = normalized.home_team.name;
  const awayName = normalized.away_team.name;

  const makeEmpty = () => ({
    fgm: null as number | null,
    fga: null as number | null,
    p3m: null as number | null,
    p3a: null as number | null,
    ftm: null as number | null,
    fta: null as number | null,
    reb: null as number | null,
    oreb: null as number | null,
    dreb: null as number | null,
    ast: null as number | null,
    stl: null as number | null,
    blk: null as number | null,
    to: null as number | null,
    pf: null as number | null,
    secondChance: null as number | null,
    paint: null as number | null,
    fastBreak: null as number | null,
    offTo: null as number | null,
    biggestLead: null as number | null,
    techFouls: null as number | null,
    flagrantFouls: null as number | null,
  });

  const home = makeEmpty();
  const away = makeEmpty();

  for (const item of q4List) {
    const stat = asObj(item);
    if (!stat) continue;
    const compId = Number(stat.competitorId);
    const target = compId === homeId ? home : compId === awayId ? away : null;
    if (!target) continue;
    const statId = Number(stat.id ?? stat.type);
    const val = stat.value ?? stat.displayValue;

    switch (statId) {
      case 5: {
        const sp = parseSplitInt(val);
        if (sp) {
          target.fgm = sp.made;
          target.fga = sp.att;
        }
        break;
      }
      case 9: {
        const sp = parseSplitInt(val);
        if (sp) {
          target.p3m = sp.made;
          target.p3a = sp.att;
        }
        break;
      }
      case 13: {
        const sp = parseSplitInt(val);
        if (sp) {
          target.ftm = sp.made;
          target.fta = sp.att;
        }
        break;
      }
      case 15: target.oreb = toNum(val); break;
      case 16: target.dreb = toNum(val); break;
      case 17: target.reb = toNum(val); break;
      case 18: target.ast = toNum(val); break;
      case 19: target.stl = toNum(val); break;
      case 20: target.to = toNum(val); break;
      case 21: target.blk = toNum(val); break;
      case 22: target.pf = toNum(val); break;
      case 24: target.fastBreak = toNum(val); break;
      case 26: target.offTo = toNum(val); break;
      case 30: target.techFouls = toNum(val); break;
      case 31: target.paint = toNum(val); break;
      case 32: target.secondChance = toNum(val); break;
      case 33: target.biggestLead = toNum(val); break;
      case 34: target.flagrantFouls = toNum(val); break;
      default: break;
    }
  }

  const p2m = (t: ReturnType<typeof makeEmpty>) =>
    t.fgm !== null && t.p3m !== null ? Math.max(0, t.fgm - t.p3m) : null;
  const p2a = (t: ReturnType<typeof makeEmpty>) =>
    t.fga !== null && t.p3a !== null ? Math.max(0, t.fga - t.p3a) : null;

  const extras = {
    ...(optionalPair(homeName, awayName, home.secondChance, away.secondChance)
      ? { pontos_segunda_chance: optionalPair(homeName, awayName, home.secondChance, away.secondChance) }
      : {}),
    ...(optionalPair(homeName, awayName, home.paint, away.paint)
      ? { pontos_no_garrafao: optionalPair(homeName, awayName, home.paint, away.paint) }
      : {}),
    ...(optionalPair(homeName, awayName, home.fastBreak, away.fastBreak)
      ? { pontos_contra_ataque: optionalPair(homeName, awayName, home.fastBreak, away.fastBreak) }
      : {}),
    ...(optionalPair(homeName, awayName, home.offTo, away.offTo)
      ? { pontos_pos_turnovers: optionalPair(homeName, awayName, home.offTo, away.offTo) }
      : {}),
    ...(optionalPair(homeName, awayName, home.biggestLead, away.biggestLead)
      ? { maior_vantagem_pts: optionalPair(homeName, awayName, home.biggestLead, away.biggestLead) }
      : {}),
    ...(optionalPair(homeName, awayName, home.techFouls, away.techFouls)
      ? { faltas_tecnicas: optionalPair(homeName, awayName, home.techFouls, away.techFouls) }
      : {}),
    ...(optionalPair(homeName, awayName, home.flagrantFouls, away.flagrantFouls)
      ? { faltas_flagrantes: optionalPair(homeName, awayName, home.flagrantFouls, away.flagrantFouls) }
      : {}),
  };

  const fullQ4: SnapshotPayload['estatisticas_quarto_4'] = {
    fg: {
      [homeName]: formatPct(home.fgm, home.fga),
      [awayName]: formatPct(away.fgm, away.fga),
    },
    '2pt': {
      [homeName]: formatPct(p2m(home), p2a(home)),
      [awayName]: formatPct(p2m(away), p2a(away)),
    },
    '3fg': {
      [homeName]: formatPct(home.p3m, home.p3a),
      [awayName]: formatPct(away.p3m, away.p3a),
    },
    ft: {
      [homeName]: formatPct(home.ftm, home.fta),
      [awayName]: formatPct(away.ftm, away.fta),
    },
    rebotes: { [homeName]: home.reb ?? 0, [awayName]: away.reb ?? 0 },
    rebotes_ofensivos: { [homeName]: home.oreb ?? 0, [awayName]: away.oreb ?? 0 },
    rebotes_defensivos: { [homeName]: home.dreb ?? 0, [awayName]: away.dreb ?? 0 },
    assistencias: { [homeName]: home.ast ?? 0, [awayName]: away.ast ?? 0 },
    steals: { [homeName]: home.stl ?? 0, [awayName]: away.stl ?? 0 },
    blocks: { [homeName]: home.blk ?? 0, [awayName]: away.blk ?? 0 },
    turnovers: { [homeName]: home.to ?? 0, [awayName]: away.to ?? 0 },
    personal_fouls: { [homeName]: home.pf ?? 0, [awayName]: away.pf ?? 0 },
    team_fouls_q4: { [homeName]: home.pf ?? 0, [awayName]: away.pf ?? 0 },
    tempos_limite: { [homeName]: 0, [awayName]: 0 },
    ...extras,
  };

  return { extras, fullQ4 };
}

export function buildSnapshotDocument(
  normalized: NormalizedBasketballGame,
  rawPayload?: Record<string, unknown> | null,
  pbpPayload?: Record<string, unknown> | null,
  standingsPayload?: Record<string, unknown> | null
): SnapshotDocument {
  const home = normalized.home_team;
  const away = normalized.away_team;
  const qDuration = normalized.period_format === '4x12' ? 12 : 10;

  const metadados: SnapshotMetadados = {
    partida: `${home.name} vs ${away.name}`,
    data_hora: normalizeDataHoraISO(normalized.start_time),
    liga: inferLeagueCode(normalized.competition_name),
    competicao: normalized.competition_name,
    duracao_real_quarto: qDuration,
    ppg_padrao_liga: inferLeaguePpg(normalized.competition_name),
  };

  const clockMetrics = computeClockMetrics(normalized, qDuration);
  const tempoRestanteMin = round2(clockMetrics.tempo_restante_segundos / 60);
  const tempoDecorridoQ4Min =
    clockMetrics.quarto < 4
      ? 0
      : round2(Math.max(0, qDuration - tempoRestanteMin));

  const hasOt =
    home.quarter_scores.OT !== null || away.quarter_scores.OT !== null;

  const pontos_por_quarto: SnapshotPontosPorQuarto = {
    q1: { home: home.quarter_scores.Q1, away: away.quarter_scores.Q1 },
    q2: { home: home.quarter_scores.Q2, away: away.quarter_scores.Q2 },
    q3: { home: home.quarter_scores.Q3, away: away.quarter_scores.Q3 },
    q4: { home: home.quarter_scores.Q4, away: away.quarter_scores.Q4 },
    ...(hasOt
      ? {
          ot: {
            home: home.quarter_scores.OT,
            away: away.quarter_scores.OT,
          },
        }
      : {}),
  };

  const q4Home = home.quarter_scores.Q4;
  const q4Away = away.quarter_scores.Q4;
  const q4Total =
    q4Home !== null || q4Away !== null ? (q4Home ?? 0) + (q4Away ?? 0) : null;
  const minutosDecorridosQ4 = tempoDecorridoQ4Min;
  const ritmoQ4PtsMin =
    minutosDecorridosQ4 > 0 && q4Total !== null
      ? round2(q4Total / minutosDecorridosQ4)
      : null;

  const parcial_q4: Record<string, number | null> = {
    [home.name]: q4Home,
    [away.name]: q4Away,
    total: q4Total,
    total_q4: q4Total,
    minutos_decorridos_q4: minutosDecorridosQ4,
    ritmo_q4_pts_min: ritmoQ4PtsMin,
  };

  const spreadAnd4Q = extractSpreadAnd4Q(normalized, rawPayload);
  const pbpInsights = analyzePlayByPlay(normalized, pbpPayload ?? null);
  const q4Official = extractQ4StatsFromGameStats(normalized, rawPayload);
  const resolvedQ4Stats: SnapshotPayload['estatisticas_quarto_4'] | undefined =
    pbpInsights.estatisticas_quarto_4
      ? {
          ...pbpInsights.estatisticas_quarto_4,
          ...q4Official.extras,
        }
      : q4Official.fullQ4;
  const feedBonus = extractFeedBonus(normalized, rawPayload);
  const resolvedBonus = feedBonus ?? pbpInsights.bonus_q4;

  const mainTotalLine =
    normalized.market_odds.linha_principal ?? normalized.market_odds.total_line;

  const seenAltLines = new Set<number>();
  const linhas_alternativas_total: SnapshotAltLinha[] = [];
  for (const alt of normalized.market_odds.alt_lines) {
    if (
      typeof alt.line === 'number' &&
      Number.isFinite(alt.line) &&
      alt.line !== mainTotalLine &&
      !seenAltLines.has(alt.line) &&
      typeof alt.over_odds === 'number' &&
      Number.isFinite(alt.over_odds) &&
      typeof alt.under_odds === 'number' &&
      Number.isFinite(alt.under_odds)
    ) {
      seenAltLines.add(alt.line);
      linhas_alternativas_total.push({
        linha: alt.line,
        over: alt.over_odds,
        under: alt.under_odds,
      });
    }
  }
  linhas_alternativas_total.sort((a, b) => a.linha - b.linha);

  const hb = home.boxscore_volume;
  const ab = away.boxscore_volume;

  const totalAcumulado =
    home.score !== null && away.score !== null ? home.score + away.score : null;

  const contexto =
    spreadAnd4Q.probabilidade_vitoria || pbpInsights.contexto_adicional
      ? {
          ...(spreadAnd4Q.probabilidade_vitoria
            ? { probabilidade_vitoria: spreadAnd4Q.probabilidade_vitoria }
            : {}),
          ...pbpInsights.contexto_adicional,
        }
      : undefined;

  const snapshot_2_meio_q4: SnapshotPayload = {
    tempo_restante_segundos: clockMetrics.tempo_restante_segundos,
    tempo_restante_min: tempoRestanteMin,
    tempo_decorrido_q4_min: tempoDecorridoQ4Min,
    posse_de_bola: pbpInsights.posse_de_bola ?? null,
    placar: {
      [home.name]: home.score,
      [away.name]: away.score,
      total_acumulado: totalAcumulado,
    },
    pontos_por_quarto,
    parcial_q4,
    mercado_odds: {
      linha_total_principal: mainTotalLine,
      odd_over_principal:
        normalized.market_odds.odd_over ?? normalized.market_odds.over_odds,
      odd_under_principal:
        normalized.market_odds.odd_under ?? normalized.market_odds.under_odds,
      spread_live: spreadAnd4Q.spread_live,
      handicap_favorito: spreadAnd4Q.handicap_favorito,
      linhas_alternativas_total,
    },
    estatisticas_boxscore: {
      fg: {
        [home.name]: formatPct(hb.FGM, hb.FGA),
        [away.name]: formatPct(ab.FGM, ab.FGA),
      },
      '3fg': {
        [home.name]: formatPct(hb['3PM'], hb['3PA']),
        [away.name]: formatPct(ab['3PM'], ab['3PA']),
      },
      ft: {
        [home.name]: formatPct(hb.FTM, hb.FTA),
        [away.name]: formatPct(ab.FTM, ab.FTA),
      },
      rebotes: {
        [home.name]: hb.REB,
        [away.name]: ab.REB,
      },
      rebotes_ofensivos: {
        [home.name]: hb.OREB,
        [away.name]: ab.OREB,
      },
      rebotes_defensivos: {
        [home.name]: hb.DREB,
        [away.name]: ab.DREB,
      },
      assistencias: {
        [home.name]: hb.AST,
        [away.name]: ab.AST,
      },
      turnovers: {
        [home.name]: hb.TO,
        [away.name]: ab.TO,
      },
      steals: {
        [home.name]: hb.STL,
        [away.name]: ab.STL,
      },
      blocks: {
        [home.name]: hb.BLK,
        [away.name]: ab.BLK,
      },
      personal_fouls: {
        [home.name]: hb.PF,
        [away.name]: ab.PF,
      },
      ...(resolvedBonus ? { bonus: resolvedBonus } : {}),
      ...(optionalPair(home.name, away.name, hb.SECOND_CHANCE_PTS, ab.SECOND_CHANCE_PTS)
        ? { pontos_segunda_chance: optionalPair(home.name, away.name, hb.SECOND_CHANCE_PTS, ab.SECOND_CHANCE_PTS) }
        : {}),
      ...(optionalPair(home.name, away.name, hb.PTS_IN_PAINT, ab.PTS_IN_PAINT)
        ? { pontos_no_garrafao: optionalPair(home.name, away.name, hb.PTS_IN_PAINT, ab.PTS_IN_PAINT) }
        : {}),
      ...(optionalPair(home.name, away.name, hb.FAST_BREAK_PTS, ab.FAST_BREAK_PTS)
        ? { pontos_contra_ataque: optionalPair(home.name, away.name, hb.FAST_BREAK_PTS, ab.FAST_BREAK_PTS) }
        : {}),
      ...(optionalPair(home.name, away.name, hb.PTS_OFF_TO, ab.PTS_OFF_TO)
        ? { pontos_pos_turnovers: optionalPair(home.name, away.name, hb.PTS_OFF_TO, ab.PTS_OFF_TO) }
        : {}),
      ...(optionalPair(home.name, away.name, hb.BIGGEST_LEAD, ab.BIGGEST_LEAD)
        ? { maior_vantagem_pts: optionalPair(home.name, away.name, hb.BIGGEST_LEAD, ab.BIGGEST_LEAD) }
        : {}),
      ...(optionalPair(home.name, away.name, hb.TECH_FOULS, ab.TECH_FOULS)
        ? { faltas_tecnicas: optionalPair(home.name, away.name, hb.TECH_FOULS, ab.TECH_FOULS) }
        : {}),
      ...(optionalPair(home.name, away.name, hb.FLAGRANT_FOULS, ab.FLAGRANT_FOULS)
        ? { faltas_flagrantes: optionalPair(home.name, away.name, hb.FLAGRANT_FOULS, ab.FLAGRANT_FOULS) }
        : {}),
    },
    ...(resolvedQ4Stats ? { estatisticas_quarto_4: resolvedQ4Stats } : {}),
    ...(contexto ? { contexto_adicional: contexto } : {}),
  };

  const season_context = resolveSeasonContext(normalized, standingsPayload);

  const rawDoc: SnapshotDocument = {
    metadados,
    linha_total_pregame: null,
    spread_pregame: null,
    snapshot_2_meio_q4,
    season_context,
  };

  return sanitizeAndValidateSnapshot(rawDoc, {
    homeName: home.name,
    awayName: away.name,
    startTimeIso: normalized.start_time,
    country: normalized.country,
  }).document;
}

/**
 * Compõe o documento final de Snapshot de uma partida única com âncoras pré-jogo
 * (explicitamente null quando vazias), eventuais capturas manuais do Q4 e
 * sanitização estrita de whitelist.
 */
export function composeSnapshotDocument(
  base: SnapshotDocument,
  recorded?: RecordedSnapshots,
  anchors?: PregameAnchors
): SnapshotDocument {
  const linhaPregame =
    anchors?.linha_total_pregame !== undefined &&
    anchors.linha_total_pregame !== null &&
    Number.isFinite(anchors.linha_total_pregame)
      ? anchors.linha_total_pregame
      : base.linha_total_pregame ?? null;

  const spreadPregame =
    anchors?.spread_pregame !== undefined &&
    anchors.spread_pregame !== null &&
    Number.isFinite(anchors.spread_pregame)
      ? anchors.spread_pregame
      : base.spread_pregame ?? null;

  const rawDoc: SnapshotDocument = {
    metadados: base.metadados,
    linha_total_pregame: linhaPregame,
    spread_pregame: spreadPregame,
    ...(recorded?.snapshot_1_inicio_q4
      ? { snapshot_1_inicio_q4: recorded.snapshot_1_inicio_q4 }
      : base.snapshot_1_inicio_q4
        ? { snapshot_1_inicio_q4: base.snapshot_1_inicio_q4 }
        : {}),
    snapshot_2_meio_q4: recorded?.snapshot_2_meio_q4 ?? base.snapshot_2_meio_q4,
    season_context: base.season_context ?? null,
  };

  return sanitizeAndValidateSnapshot(rawDoc).document;
}
