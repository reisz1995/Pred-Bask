import type {
  AltTotalLine,
  BoxscoreVolume,
  DiscoveredCompetition,
  DiscoveredGameSummary,
  IntegrityStatus,
  MarketOdds,
  NormalizedBasketballGame,
  NormalizedTeamStats,
  QuarterScores,
} from './types';
import { isProfessionalBasketballLeague } from './leagues';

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
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(',', '.');
    if (!cleaned || cleaned === '-') return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toInt(val: unknown): number | null {
  const n = toNum(val);
  return n !== null ? Math.round(n) : null;
}

function normalizeLabel(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function inferPeriodFormat(competitionName: string): '4x10' | '4x12' {
  const norm = normalizeLabel(competitionName);
  // WNBA e Summer League jogam 4x10; não caem na regra 4x12 da NBA.
  if (norm.includes('wnba') || norm.includes('summer league')) return '4x10';
  if (
    norm.includes('nba') ||
    norm.includes('g league') ||
    norm.includes('g-league') ||
    norm.includes('cba') ||
    norm.includes('pba')
  ) {
    return '4x12';
  }
  return '4x10';
}

export function mapStatus(
  rawGame: RawObj
): { status: NormalizedBasketballGame['status']; status_label: string } {
  const statusGroup = toInt(rawGame.statusGroup);
  const statusText = String(
    rawGame.statusText ?? rawGame.shortStatusText ?? ''
  ).trim();
  const normText = normalizeLabel(statusText);

  // statusGroup é a fonte mais confiável; o texto é apenas fallback.
  if (statusGroup === 4) {
    return { status: 'finished', status_label: statusText || 'Encerrado' };
  }
  if (statusGroup === 3) {
    return { status: 'live', status_label: statusText || 'Ao Vivo' };
  }
  if (statusGroup === 2) {
    return { status: 'scheduled', status_label: statusText || 'Agendado' };
  }

  if (
    /(^|\s)(final|encerrado|terminado|ended|ft)(\s|$)/.test(normText) ||
    normText === 'fim' ||
    normText.includes('fim de jogo') ||
    normText.includes('fim da partida')
  ) {
    return { status: 'finished', status_label: statusText || 'Encerrado' };
  }
  if (
    /(^|\s)(ao vivo|live|quarter|quarto|periodo|intervalo|halftime|overtime|prorrog\w*|ot)(\s|$)/.test(
      normText
    ) ||
    normText.includes('primeiro tempo') ||
    normText.includes('segundo tempo')
  ) {
    return { status: 'live', status_label: statusText || 'Ao Vivo' };
  }
  if (
    /(^|\s)(agend\w*|program\w*|sched\w*|not started|nao iniciado|em breve)(\s|$)/.test(
      normText
    )
  ) {
    return { status: 'scheduled', status_label: statusText || 'Agendado' };
  }
  if (/(adiad\w*|postpon\w*|cancel\w*|susp\w*)/.test(normText)) {
    return { status: 'postponed', status_label: statusText || 'Adiado' };
  }

  return {
    status: 'unknown',
    status_label: statusText || 'Desconhecido',
  };
}

function emptyBoxscore(): BoxscoreVolume {
  return {
    FGM: null,
    FGA: null,
    '2PM': null,
    '2PA': null,
    '3PM': null,
    '3PA': null,
    FTM: null,
    FTA: null,
    OREB: null,
    DREB: null,
    REB: null,
    AST: null,
    TO: null,
    STL: null,
    BLK: null,
    PF: null,
    SECOND_CHANCE_PTS: null,
    PTS_IN_PAINT: null,
    FAST_BREAK_PTS: null,
    PTS_OFF_TO: null,
    BIGGEST_LEAD: null,
    TECH_FOULS: null,
    FLAGRANT_FOULS: null,
  };
}

function emptyQuarters(): QuarterScores {
  return {
    Q1: null,
    Q2: null,
    Q3: null,
    Q4: null,
    OT: null,
  };
}

function parseMadeAttempted(rawValue: unknown): {
  made: number | null;
  attempted: number | null;
} {
  if (typeof rawValue === 'number') {
    return { made: Math.round(rawValue), attempted: null };
  }
  if (typeof rawValue !== 'string') {
    return { made: null, attempted: null };
  }
  // Strip percentages in parentheses like "34/72 (47%)" or "12-28"
  const stripped = rawValue.replace(/\([^)]*\)/g, '').trim();
  const match = stripped.match(/(\d+)\s*[\/\-]\s*(\d+)/);
  if (match) {
    return {
      made: parseInt(match[1], 10),
      attempted: parseInt(match[2], 10),
    };
  }
  const single = toInt(stripped);
  return { made: single, attempted: null };
}

function extractQuarterScores(
  rawGame: RawObj,
  competitor: RawObj | null,
  side: 'home' | 'away'
): QuarterScores {
  const quarters = emptyQuarters();
  const stages = asArr(rawGame.stages);

  let otSum = 0;
  let hasOt = false;

  for (const item of stages) {
    const st = asObj(item);
    if (!st) continue;
    const rawName = String(st.shortName ?? st.name ?? '').trim();
    const norm = normalizeLabel(rawName);
    const val = toInt(
      side === 'home' ? st.homeCompetitorScore : st.awayCompetitorScore
    );
    if (val === null || val < 0) continue;

    if (
      norm === 'q1' ||
      norm === '1q' ||
      norm === '1' ||
      norm.startsWith('1o q') ||
      norm.startsWith('1º q') ||
      norm.includes('1st') ||
      norm.includes('1o per') ||
      norm.includes('first')
    ) {
      quarters.Q1 = val;
    } else if (
      norm === 'q2' ||
      norm === '2q' ||
      norm === '2' ||
      norm.startsWith('2o q') ||
      norm.startsWith('2º q') ||
      norm.includes('2nd') ||
      norm.includes('2o per') ||
      norm.includes('second')
    ) {
      quarters.Q2 = val;
    } else if (
      norm === 'q3' ||
      norm === '3q' ||
      norm === '3' ||
      norm.startsWith('3o q') ||
      norm.startsWith('3º q') ||
      norm.includes('3rd') ||
      norm.includes('3o per') ||
      norm.includes('third')
    ) {
      quarters.Q3 = val;
    } else if (
      norm === 'q4' ||
      norm === '4q' ||
      norm === '4' ||
      norm.startsWith('4o q') ||
      norm.startsWith('4º q') ||
      norm.includes('4th') ||
      norm.includes('4o per') ||
      norm.includes('fourth')
    ) {
      quarters.Q4 = val;
    } else if (
      norm.includes('ot') ||
      norm.includes('prorrog') ||
      norm.includes('overtime') ||
      norm === 'et' ||
      norm.includes('extra')
    ) {
      otSum += val;
      hasOt = true;
    }
  }

  // Fallback: check competitor.linescores if stages were empty
  if (
    quarters.Q1 === null &&
    quarters.Q2 === null &&
    quarters.Q3 === null &&
    quarters.Q4 === null &&
    competitor
  ) {
    const lineScores = asArr(competitor.linescores ?? competitor.lineScores);
    lineScores.forEach((ls, idx) => {
      const obj = asObj(ls);
      const val = obj ? toInt(obj.score ?? obj.value) : toInt(ls);
      if (val === null || val < 0) return;
      if (idx === 0) quarters.Q1 = val;
      else if (idx === 1) quarters.Q2 = val;
      else if (idx === 2) quarters.Q3 = val;
      else if (idx === 3) quarters.Q4 = val;
      else {
        otSum += val;
        hasOt = true;
      }
    });
  }

  if (hasOt) {
    quarters.OT = otSum;
  }

  return quarters;
}

function isPercentageStat(normName: string): boolean {
  return (
    normName.includes('%') ||
    normName.includes('aproveitamento') ||
    normName.includes('percentual') ||
    normName.includes('percentage') ||
    normName.includes('efg') ||
    normName.includes('true shooting')
  );
}

function applyStatToBox(
  box: BoxscoreVolume,
  rawName: string,
  valRaw: unknown,
  accumulate = false,
  statId: number | null = null
) {
  const addInt = (key: keyof BoxscoreVolume, n: number | null) => {
    if (n === null) return;
    if (accumulate) {
      box[key] = (box[key] ?? 0) + n;
    } else {
      box[key] = n;
    }
  };

  // Prioritize official 365Scores numeric stat ID / player stat type when available
  // so localized labels (e.g., "Faltas sem bola" for Flagrant Fouls) never collide.
  if (statId !== null) {
    switch (statId) {
      case 5: {
        const parsed = parseMadeAttempted(valRaw);
        addInt('FGM', parsed.made);
        addInt('FGA', parsed.attempted);
        return;
      }
      case 9: {
        const parsed = parseMadeAttempted(valRaw);
        addInt('3PM', parsed.made);
        addInt('3PA', parsed.attempted);
        return;
      }
      case 13: {
        const parsed = parseMadeAttempted(valRaw);
        addInt('FTM', parsed.made);
        addInt('FTA', parsed.attempted);
        return;
      }
      case 15:
        addInt('OREB', toInt(valRaw));
        return;
      case 16:
        addInt('DREB', toInt(valRaw));
        return;
      case 17:
        addInt('REB', toInt(valRaw));
        return;
      case 18:
        addInt('AST', toInt(valRaw));
        return;
      case 19:
        addInt('STL', toInt(valRaw));
        return;
      case 20:
        addInt('TO', toInt(valRaw));
        return;
      case 21:
        addInt('BLK', toInt(valRaw));
        return;
      case 22:
        addInt('PF', toInt(valRaw));
        return;
      case 24:
        addInt('FAST_BREAK_PTS', toInt(valRaw));
        return;
      case 26:
        addInt('PTS_OFF_TO', toInt(valRaw));
        return;
      case 30:
        addInt('TECH_FOULS', toInt(valRaw));
        return;
      case 31:
        addInt('PTS_IN_PAINT', toInt(valRaw));
        return;
      case 32:
        addInt('SECOND_CHANCE_PTS', toInt(valRaw));
        return;
      case 33:
        addInt('BIGGEST_LEAD', toInt(valRaw));
        return;
      case 34:
        addInt('FLAGRANT_FOULS', toInt(valRaw));
        return;
      case 1: // Minutos
      case 2: // Pontos
      case 23: // Plus/Minus
        return;
      default:
        break;
    }
  }

  const norm = normalizeLabel(rawName);
  if (!norm || isPercentageStat(norm)) return;

  // Composite / advanced team stats checked BEFORE generic matches (turnovers / fouls)
  if (
    norm.includes('segunda chance') ||
    norm.includes('second chance') ||
    norm.includes('2nd chance') ||
    norm.includes('2a chance')
  ) {
    addInt('SECOND_CHANCE_PTS', toInt(valRaw));
    return;
  }

  if (
    norm.includes('garrafao') ||
    norm.includes('in the paint') ||
    norm.includes('points in paint') ||
    norm === 'pitp'
  ) {
    addInt('PTS_IN_PAINT', toInt(valRaw));
    return;
  }

  if (
    norm.includes('contra ataque') ||
    norm.includes('contra-ataque') ||
    norm.includes('fast break') ||
    norm.includes('fastbreak')
  ) {
    addInt('FAST_BREAK_PTS', toInt(valRaw));
    return;
  }

  if (
    norm.includes('pos turnover') ||
    norm.includes('apos turnover') ||
    norm.includes('off turnover') ||
    norm.includes('de turnover') ||
    norm.includes('pts off to') ||
    norm.includes('points off to')
  ) {
    addInt('PTS_OFF_TO', toInt(valRaw));
    return;
  }

  if (
    norm.includes('maior vantagem') ||
    norm.includes('biggest lead') ||
    norm.includes('largest lead') ||
    norm === 'vantagem'
  ) {
    addInt('BIGGEST_LEAD', toInt(valRaw));
    return;
  }

  if (
    norm.includes('falta tecnica') ||
    norm.includes('faltas tecnicas') ||
    norm.includes('technical foul') ||
    norm.includes('tech foul')
  ) {
    addInt('TECH_FOULS', toInt(valRaw));
    return;
  }

  if (
    norm.includes('flagrant') ||
    norm.includes('flagrante') ||
    norm.includes('faltas sem bola') ||
    norm.includes('falta sem bola')
  ) {
    addInt('FLAGRANT_FOULS', toInt(valRaw));
    return;
  }

  // 3-Pointers
  if (
    norm.includes('3 pontos') ||
    norm.includes('3-point') ||
    norm.includes('3pt') ||
    norm.includes('3 point') ||
    norm.includes('triplos') ||
    norm === '3p' ||
    norm === '3pm/3pa' ||
    norm.includes('cestas de 3') ||
    norm.includes('arremessos de 3')
  ) {
    const parsed = parseMadeAttempted(valRaw);
    if (norm.includes('tentad') || norm.includes('attempt') || norm === '3pa') {
      addInt('3PA', parsed.made);
    } else if (norm.includes('convert') || norm === '3pm') {
      addInt('3PM', parsed.made);
    } else {
      addInt('3PM', parsed.made);
      addInt('3PA', parsed.attempted);
    }
    return;
  }

  // 2-Pointers
  if (
    norm.includes('2 pontos') ||
    norm.includes('2-point') ||
    norm.includes('2pt') ||
    norm.includes('2 point') ||
    norm === '2p' ||
    norm === '2pm/2pa' ||
    norm.includes('cestas de 2') ||
    norm.includes('arremessos de 2')
  ) {
    const parsed = parseMadeAttempted(valRaw);
    if (norm.includes('tentad') || norm.includes('attempt') || norm === '2pa') {
      addInt('2PA', parsed.made);
    } else if (norm.includes('convert') || norm === '2pm') {
      addInt('2PM', parsed.made);
    } else {
      addInt('2PM', parsed.made);
      addInt('2PA', parsed.attempted);
    }
    return;
  }

  // Field Goals Total
  if (
    norm.includes('arremessos de quadra') ||
    norm.includes('arremessos de campo') ||
    norm.includes('field goal') ||
    norm === 'fg' ||
    norm === 'fgm/fga' ||
    norm.includes('tiros de campo') ||
    norm.includes('lances de campo')
  ) {
    const parsed = parseMadeAttempted(valRaw);
    if (norm.includes('tentad') || norm.includes('attempt') || norm === 'fga') {
      addInt('FGA', parsed.made);
    } else if (norm.includes('convert') || norm === 'fgm') {
      addInt('FGM', parsed.made);
    } else {
      addInt('FGM', parsed.made);
      addInt('FGA', parsed.attempted);
    }
    return;
  }

  // Free Throws
  if (
    norm.includes('lances livres') ||
    norm.includes('lance livre') ||
    norm.includes('free throw') ||
    norm.includes('tiros livres') ||
    norm === 'ft' ||
    norm === 'ftm/fta'
  ) {
    const parsed = parseMadeAttempted(valRaw);
    if (norm.includes('tentad') || norm.includes('attempt') || norm === 'fta') {
      addInt('FTA', parsed.made);
    } else if (norm.includes('convert') || norm === 'ftm') {
      addInt('FTM', parsed.made);
    } else {
      addInt('FTM', parsed.made);
      addInt('FTA', parsed.attempted);
    }
    return;
  }

  // Offensive Rebounds
  if (
    norm.includes('rebotes ofensiv') ||
    norm.includes('rebote ofensiv') ||
    norm.includes('offensive rebound') ||
    norm.includes('reb. ofens') ||
    norm.includes('rebotes de ataque') ||
    norm === 'oreb' ||
    norm === 'orb'
  ) {
    addInt('OREB', toInt(valRaw));
    return;
  }

  // Defensive Rebounds
  if (
    norm.includes('rebotes defensiv') ||
    norm.includes('rebote defensiv') ||
    norm.includes('defensive rebound') ||
    norm.includes('reb. defens') ||
    norm.includes('rebotes de defesa') ||
    norm === 'dreb' ||
    norm === 'drb'
  ) {
    addInt('DREB', toInt(valRaw));
    return;
  }

  // Total Rebounds
  if (
    norm === 'rebotes' ||
    norm === 'total de rebotes' ||
    norm === 'rebounds' ||
    norm === 'total rebounds' ||
    norm === 'reb' ||
    norm === 'trb'
  ) {
    addInt('REB', toInt(valRaw));
    return;
  }

  // Assists
  if (
    norm.includes('assistenc') ||
    norm.includes('assist') ||
    norm === 'ast'
  ) {
    addInt('AST', toInt(valRaw));
    return;
  }

  // Turnovers
  if (
    norm.includes('turnover') ||
    norm.includes('perdas de bola') ||
    norm.includes('perda de bola') ||
    norm.includes('erros') ||
    norm === 'to' ||
    norm === 'tov'
  ) {
    addInt('TO', toInt(valRaw));
    return;
  }

  // Steals
  if (
    norm.includes('roubos') ||
    norm.includes('roubadas') ||
    norm.includes('steal') ||
    norm === 'stl'
  ) {
    addInt('STL', toInt(valRaw));
    return;
  }

  // Blocks
  if (
    norm.includes('tocos') ||
    norm.includes('toco') ||
    norm.includes('bloqueio') ||
    norm.includes('block') ||
    norm === 'blk'
  ) {
    addInt('BLK', toInt(valRaw));
    return;
  }

  // Personal Fouls (strictly personal/generic, excluding technical/flagrant checked above)
  if (
    norm.includes('falta pessoal') ||
    norm.includes('faltas pessoais') ||
    norm.includes('personal foul') ||
    norm === 'faltas' ||
    norm === 'fouls' ||
    norm === 'pf'
  ) {
    addInt('PF', toInt(valRaw));
  }
}

interface BoxscoreExtraction {
  box: BoxscoreVolume;
  source: 'team' | 'players' | 'none';
  player_points_sum: number | null;
}

function isPointsStat(normName: string): boolean {
  return normName === 'pontos' || normName === 'points' || normName === 'pts';
}

function extractBoxscoreVolume(
  rawGame: RawObj,
  competitor: RawObj | null
): BoxscoreExtraction {
  const box = emptyBoxscore();
  if (!competitor) {
    return { box, source: 'none', player_points_sum: null };
  }

  // Gather candidate stat arrays: competitor.statistics or game.statistics filtered by competitorId
  const compId = toInt(competitor.id);
  const compStats = asArr(competitor.statistics);

  const gameStats = asArr(rawGame.statistics).filter((s) => {
    const obj = asObj(s);
    if (!obj) return false;
    if (compId !== null && obj.competitorId !== undefined) {
      return toInt(obj.competitorId) === compId;
    }
    return false;
  });

  const statsList = compStats.length > 0 ? compStats : gameStats;

  let source: BoxscoreExtraction['source'] = 'none';
  let playerPointsSum: number | null = null;

  if (statsList.length > 0) {
    source = 'team';
    for (const item of statsList) {
      const stat = asObj(item);
      if (!stat) continue;
      const rawName = String(stat.name ?? stat.shortName ?? '').trim();
      const statId = toInt(stat.id ?? stat.type);
      if (!rawName && statId === null) continue;
      const valRaw = stat.value ?? stat.displayValue ?? stat.total;
      applyStatToBox(box, rawName, valRaw, false, statId);
    }
  } else {
    // Fallback: aggregate player-level boxscore from competitor.lineups.members[].stats (standard in 365Scores /web/game/)
    const lineups = asObj(competitor.lineups);
    const members = asArr(lineups?.members);
    let sawStats = false;
    let pointsSum = 0;
    let sawPoints = false;

    for (const m of members) {
      const member = asObj(m);
      if (!member) continue;
      const pStats = asArr(member.stats);
      for (const item of pStats) {
        const stat = asObj(item);
        if (!stat) continue;
        const rawName = String(stat.name ?? stat.shortName ?? '').trim();
        const statId = toInt(stat.type ?? stat.id);
        if (!rawName && statId === null) continue;
        const valRaw = stat.value ?? stat.displayValue;
        sawStats = true;

        if (statId === 2 || isPointsStat(normalizeLabel(rawName))) {
          const pts = toInt(valRaw);
          if (pts !== null) {
            pointsSum += pts;
            sawPoints = true;
          }
          continue;
        }

        applyStatToBox(box, rawName, valRaw, true, statId);
      }
    }

    if (sawStats) source = 'players';
    playerPointsSum = sawPoints ? pointsSum : null;
  }

  // Derive FGM/FGA from 2P + 3P if missing
  if (box.FGM === null && box['2PM'] !== null && box['3PM'] !== null) {
    box.FGM = box['2PM'] + box['3PM'];
  }
  if (box.FGA === null && box['2PA'] !== null && box['3PA'] !== null) {
    box.FGA = box['2PA'] + box['3PA'];
  }

  // Derive 2PM/2PA from FG - 3P if missing
  if (box['2PM'] === null && box.FGM !== null && box['3PM'] !== null) {
    box['2PM'] = Math.max(0, box.FGM - box['3PM']);
  }
  if (box['2PA'] === null && box.FGA !== null && box['3PA'] !== null) {
    box['2PA'] = Math.max(0, box.FGA - box['3PA']);
  }

  // Derive REB from OREB + DREB if missing
  if (box.REB === null && box.OREB !== null && box.DREB !== null) {
    box.REB = box.OREB + box.DREB;
  }

  return { box, source, player_points_sum: playerPointsSum };
}

function computeReconstructedPoints(box: BoxscoreVolume): number | null {
  const twoMade =
    box['2PM'] !== null
      ? box['2PM']
      : box.FGM !== null && box['3PM'] !== null
        ? Math.max(0, box.FGM - box['3PM'])
        : null;
  const threeMade = box['3PM'];
  const ftMade = box.FTM;

  if (twoMade === null && threeMade === null && ftMade === null) {
    return null;
  }

  if (twoMade === null || threeMade === null || ftMade === null) {
    return null;
  }

  return twoMade * 2 + threeMade * 3 + ftMade;
}

function parseLineNumberFromText(text: string): number | null {
  const m = text.match(/(\d+(?:[.,]\d+)?)/);
  if (!m) return null;
  const val = parseFloat(m[1].replace(',', '.'));
  return Number.isFinite(val) ? val : null;
}

// IDs de mercados que não são o total de pontos da partida inteira.
// No feed live, 72/73/74/77 são totais de pontos/rebotes/assistências/3pts.
const NON_FULL_GAME_TOTAL_IDS = new Set([33, 35, 72, 73, 74, 77]);

function isFullGameTotalMarket(
  name: string,
  lineTypeId: number | null
): boolean {
  if (lineTypeId !== null) {
    if (lineTypeId === 2 || lineTypeId === 34) return true;
    if (NON_FULL_GAME_TOTAL_IDS.has(lineTypeId)) return false;
  }

  const norm = normalizeLabel(name);
  if (!norm) return false;
  if (
    norm.includes('assist') ||
    norm.includes('rebote') ||
    norm.includes('rebound') ||
    norm.includes('3 ponto') ||
    norm.includes('3pt') ||
    norm.includes('triplo') ||
    norm.includes('quarto') ||
    norm.includes('periodo') ||
    norm.includes('period') ||
    norm.includes('1q') ||
    norm.includes('2q') ||
    norm.includes('3q') ||
    norm.includes('4q') ||
    norm.includes('jogador') ||
    norm.includes('player') ||
    norm.includes('equipe') ||
    norm.includes('team')
  ) {
    return false;
  }

  return (
    norm.includes('total') ||
    norm.includes('over/under') ||
    norm.includes('over / under') ||
    norm.includes('mais/menos') ||
    norm.includes('acima/abaixo') ||
    norm.includes('totais')
  );
}

export function extractMarketOdds(
  rawGame: RawObj,
  rootPayload?: RawObj
): MarketOdds {
  const result: MarketOdds = {
    total_line: null,
    over_odds: null,
    under_odds: null,
    linha_principal: null,
    odd_over: null,
    odd_under: null,
    bookmaker: null,
    last_update: null,
    source: 'indisponivel',
    home_ml_odds: null,
    away_ml_odds: null,
    alt_lines: [],
  };

  const bookmakersMap = new Map<number, string>();
  for (const bmRaw of [
    ...asArr(rawGame.bookmakers),
    ...asArr(rootPayload?.bookmakers),
  ]) {
    const bmObj = asObj(bmRaw);
    const bmId = toInt(bmObj?.id);
    const bmName = String(bmObj?.name ?? '').trim();
    if (bmId !== null && bmName) {
      bookmakersMap.set(bmId, bmName);
    }
  }

  const rawGameId = toInt(rawGame.id);
  const candidates: unknown[] = [];

  const pushIfPresent = (val: unknown) => {
    if (!val) return;
    if (Array.isArray(val)) {
      candidates.push(...val);
    } else if (typeof val === 'object') {
      candidates.push(val);
    }
  };

  const hasBetsLines =
    asArr(rawGame.betsLines).length > 0 ||
    asArr(rootPayload?.betsLines).length > 0 ||
    asArr(rootPayload?.lines).length > 0;

  // liveOdds.lines e /web/bets/lines/ (betsLines) trazem totais ao vivo e pré-jogo
  // (ex.: { lineTypeId: 34, internalOptionValue: "156.5" }).
  pushIfPresent(rawGame.betsLines);
  pushIfPresent(rawGame.liveOdds);
  pushIfPresent(rawGame.mainOdds);
  pushIfPresent(rawGame.bestOdds);
  pushIfPresent(rawGame.odds);
  pushIfPresent(rawGame.allOdds);
  if (rootPayload) {
    pushIfPresent(rootPayload.betsLines);
    pushIfPresent(rootPayload.lines);
    pushIfPresent(rootPayload.odds);
    pushIfPresent(rootPayload.mainOdds);
  }

  let homeMlOdds: number | null = null;
  let awayMlOdds: number | null = null;
  const homeCompObj = asObj(rawGame.homeCompetitor);
  const awayCompObj = asObj(rawGame.awayCompetitor);
  const homeNameNorm = normalizeLabel(String(homeCompObj?.name ?? ''));
  const awayNameNorm = normalizeLabel(String(awayCompObj?.name ?? ''));
  const homeShortNorm = normalizeLabel(
    String(homeCompObj?.symbolicName ?? homeCompObj?.shortName ?? '')
  );
  const awayShortNorm = normalizeLabel(
    String(awayCompObj?.symbolicName ?? awayCompObj?.shortName ?? '')
  );

  const collectedLines = new Map<
    number,
    {
      over_odds: number | null;
      under_odds: number | null;
      isMain: boolean;
      bookmaker: string | null;
      last_update: string | null;
    }
  >();

  for (const item of candidates) {
    const oddsObj = asObj(item);
    if (!oddsObj) continue;

    const nestedLines = asArr(oddsObj.lines ?? oddsObj.markets);
    const itemsToInspect = nestedLines.length > 0 ? nestedLines : [oddsObj];

    for (const sub of itemsToInspect) {
      const lineObj = asObj(sub);
      if (!lineObj) continue;

      const lineGameId = toInt(lineObj.gameId ?? oddsObj.gameId);
      if (rawGameId !== null && lineGameId !== null && lineGameId !== rawGameId) {
        continue;
      }

      const lineTypeObj = asObj(lineObj.lineType ?? oddsObj.lineType);
      const marketName = String(
        lineTypeObj?.name ??
          lineTypeObj?.title ??
          lineObj.lineTypeName ??
          lineObj.name ??
          oddsObj.lineTypeName ??
          oddsObj.name ??
          ''
      );
      const lineTypeId = toInt(
        lineObj.lineTypeId ?? lineTypeObj?.id ?? oddsObj.lineTypeId
      );
      const options = asArr(lineObj.options);

      const optionNames = options
        .map((o) => normalizeLabel(String(asObj(o)?.name ?? '')))
        .join(' ');
      const marketIsTotal = isFullGameTotalMarket(marketName, lineTypeId);
      const emptyMarketName = !normalizeLabel(marketName).trim();
      const hasExplicitOuOptions =
        optionNames.includes('over') ||
        optionNames.includes('under') ||
        optionNames.includes('mais de') ||
        optionNames.includes('menos de') ||
        optionNames.includes('mais que') ||
        optionNames.includes('menos que') ||
        optionNames.includes('acima') ||
        optionNames.includes('abaixo');

      const marketNorm = normalizeLabel(marketName);
      const isQuarterOrPropMarket =
        marketNorm.includes('quarto') ||
        marketNorm.includes('quarter') ||
        marketNorm.includes('1q') ||
        marketNorm.includes('2q') ||
        marketNorm.includes('3q') ||
        marketNorm.includes('4q') ||
        marketNorm.includes('jogador') ||
        marketNorm.includes('player') ||
        marketNorm.includes('half') ||
        marketNorm.includes('tempo');

      // Captura Moneyline (Vencedor da partida) quando disponível no feed/betsLines
      const isMoneylineMarket =
        !isQuarterOrPropMarket &&
        options.length === 2 &&
        (lineTypeId === 1 ||
          marketNorm.includes('moneyline') ||
          marketNorm.includes('vencedor') ||
          marketNorm.includes('winner') ||
          marketNorm.includes('resultado final') ||
          marketNorm === 'ml' ||
          marketNorm === '1 2' ||
          marketNorm === '12');

      if (isMoneylineMarket && homeMlOdds === null && awayMlOdds === null) {
        let hMl: number | null = null;
        let aMl: number | null = null;
        for (const optRaw of options) {
          const opt = asObj(optRaw);
          if (!opt) continue;
          const optNum = toInt(opt.num);
          const optNameNorm = normalizeLabel(
            String(opt.name ?? opt.shortName ?? '')
          );
          const rateObj = asObj(opt.rate);
          const rate =
            toNum(rateObj?.decimal) ??
            toNum(opt.rate ?? opt.decimalRate ?? opt.odds);
          if (rate === null || rate <= 1) continue;

          const isHomeOpt =
            optNum === 1 ||
            optNameNorm === '1' ||
            optNameNorm === 'home' ||
            optNameNorm === 'casa' ||
            (homeNameNorm.length >= 3 && optNameNorm.includes(homeNameNorm)) ||
            (homeShortNorm.length >= 2 && optNameNorm === homeShortNorm);
          const isAwayOpt =
            optNum === 2 ||
            optNameNorm === '2' ||
            optNameNorm === 'away' ||
            optNameNorm === 'visitante' ||
            (awayNameNorm.length >= 3 && optNameNorm.includes(awayNameNorm)) ||
            (awayShortNorm.length >= 2 && optNameNorm === awayShortNorm);

          if (isHomeOpt) hMl = rate;
          else if (isAwayOpt) aMl = rate;
        }
        if (hMl !== null || aMl !== null) {
          homeMlOdds = hMl;
          awayMlOdds = aMl;
        }
      }

      // Só aceita mercados claramente de total da partida inteira. Isso evita
      // confundir "Total de assistências/rebotes/3pts" e linhas por quarto
      // (ex.: lineTypeId 72–77 no feed live) com o total do jogo.
      if (!marketIsTotal && !(emptyMarketName && hasExplicitOuOptions)) {
        continue;
      }

      let lineVal = toNum(
        lineObj.line ??
          lineObj.total ??
          lineObj.handicap ??
          lineObj.internalOptionValue ??
          lineObj.internalOption ??
          lineObj.internalLine
      );
      let overOdds: number | null = null;
      let underOdds: number | null = null;

      const lineBookmakerId = toInt(
        lineObj.bookmakerId ??
          oddsObj.bookmakerId ??
          asObj(options[0])?.bookmakerId
      );
      const bookmakerName =
        String(
          asObj(lineObj.bookmaker)?.name ??
            asObj(oddsObj.bookmaker)?.name ??
            lineObj.bookmakerName ??
            oddsObj.bookmakerName ??
            (lineBookmakerId !== null ? bookmakersMap.get(lineBookmakerId) : '') ??
            ''
        ).trim() || null;
      const lastUpdate =
        String(
          lineObj.lastUpdate ??
            lineObj.last_update ??
            oddsObj.lastUpdate ??
            oddsObj.last_update ??
            ''
        ).trim() || null;

      for (const optRaw of options) {
        const opt = asObj(optRaw);
        if (!opt) continue;
        const rawOptName = String(opt.name ?? opt.shortName ?? '');
        const optName = normalizeLabel(rawOptName);
        const optNum = toInt(opt.num);
        const rateObj = asObj(opt.rate);
        const rate =
          toNum(rateObj?.decimal) ??
          toNum(opt.rate ?? opt.decimalRate ?? opt.odds);
        const optLine =
          toNum(opt.line ?? opt.handicap ?? opt.lead) ??
          parseLineNumberFromText(optName);

        if (lineVal === null && optLine !== null) {
          lineVal = optLine;
        }

        let isOver =
          optName.includes('over') ||
          optName.includes('mais') ||
          optName.includes('acima') ||
          optName.startsWith('o ');
        let isUnder =
          optName.includes('under') ||
          optName.includes('menos') ||
          optName.includes('abaixo') ||
          optName.startsWith('u ');

        // O feed live usa "- 222.5" (under) e "+ 222.5" (over), às vezes
        // apenas com num=1/num=2 em vez de rótulos "Mais/Menos".
        if (!isOver && !isUnder) {
          if (/^\s*\+/.test(rawOptName)) isOver = true;
          else if (/^\s*[-–—]/.test(rawOptName)) isUnder = true;
          else if (optNum === 2) isOver = true;
          else if (optNum === 1) isUnder = true;
        }

        if (isOver) {
          overOdds = rate;
        } else if (isUnder) {
          underOdds = rate;
        }
      }

      if (lineVal !== null && lineVal > 40) {
        const isMain = Boolean(
          lineObj.isMain ?? lineObj.isDefault ?? oddsObj.isMain
        );
        const existing = collectedLines.get(lineVal);
        if (!existing || isMain) {
          collectedLines.set(lineVal, {
            over_odds: overOdds ?? existing?.over_odds ?? null,
            under_odds: underOdds ?? existing?.under_odds ?? null,
            isMain: isMain || existing?.isMain || false,
            bookmaker: bookmakerName ?? existing?.bookmaker ?? null,
            last_update: lastUpdate ?? existing?.last_update ?? null,
          });
        }
      }
    }
  }

  if (collectedLines.size > 0) {
    const entries = Array.from(collectedLines.entries());
    const completeEntries = entries.filter(
      ([, v]) => v.over_odds !== null && v.under_odds !== null
    );
    const mostBalanced =
      completeEntries.length > 0
        ? completeEntries.reduce((best, curr) => {
            const bestDiff = Math.abs(
              (best[1].over_odds ?? 0) - (best[1].under_odds ?? 0)
            );
            const currDiff = Math.abs(
              (curr[1].over_odds ?? 0) - (curr[1].under_odds ?? 0)
            );
            return currDiff < bestDiff ? curr : best;
          })
        : undefined;

    const mainEntry =
      entries.find(([, v]) => v.isMain) ??
      mostBalanced ??
      entries[0];

    result.total_line = mainEntry[0];
    result.over_odds = mainEntry[1].over_odds;
    result.under_odds = mainEntry[1].under_odds;
    result.linha_principal = mainEntry[0];
    result.odd_over = mainEntry[1].over_odds;
    result.odd_under = mainEntry[1].under_odds;
    result.bookmaker = mainEntry[1].bookmaker;
    result.last_update = mainEntry[1].last_update;

    result.alt_lines = entries
      .filter(([line]) => line !== mainEntry[0])
      .sort((a, b) => a[0] - b[0])
      .map(([line, v]) => ({
        line,
        over_odds: v.over_odds,
        under_odds: v.under_odds,
      }));
  }

  result.home_ml_odds = homeMlOdds;
  result.away_ml_odds = awayMlOdds;
  if (result.total_line !== null || homeMlOdds !== null || awayMlOdds !== null) {
    result.source = hasBetsLines ? '365scores_bets_lines' : '365scores_feed';
  }

  return result;
}

function normalizeTeam(
  rawGame: RawObj,
  competitor: RawObj | null,
  side: 'home' | 'away'
): NormalizedTeamStats {
  const rawScore = toInt(competitor?.score);
  const score = rawScore !== null && rawScore >= 0 ? rawScore : null;
  const quarterScores = extractQuarterScores(rawGame, competitor, side);
  const extraction = extractBoxscoreVolume(rawGame, competitor);
  const boxscore = extraction.box;
  const reconstructed = computeReconstructedPoints(boxscore);

  // O volume por jogador costuma chegar incompleto/atrasado durante jogos ao vivo.
  // Só consideramos a auditoria confiável quando a soma de pontos dos jogadores
  // fecha com o placar oficial (ou quando a fonte é o agregado do time).
  const complete =
    extraction.source === 'team'
      ? true
      : extraction.source === 'players' &&
          score !== null &&
          extraction.player_points_sum !== null
        ? extraction.player_points_sum === score
        : false;

  const mismatch =
    score !== null && reconstructed !== null
      ? reconstructed !== score
      : false;

  const delta =
    score !== null && reconstructed !== null
      ? reconstructed - score
      : null;

  const integrityStatus: IntegrityStatus = mismatch
    ? 'mismatch'
    : complete && reconstructed !== null
      ? 'ok'
      : 'unverifiable';

  return {
    id: toInt(competitor?.id) ?? 0,
    name: String(competitor?.name ?? (side === 'home' ? 'Mandante' : 'Visitante')),
    short_name: String(
      competitor?.symbolicName ??
        competitor?.shortName ??
        competitor?.name ??
        (side === 'home' ? 'HOME' : 'AWAY')
    ),
    score,
    quarter_scores: quarterScores,
    boxscore_volume: boxscore,
    reconstructed_points: reconstructed,
    score_mismatch: mismatch,
    score_delta: delta,
    boxscore_source: extraction.source,
    boxscore_complete: complete,
    player_points_sum: extraction.player_points_sum,
    integrity_status: integrityStatus,
  };
}

export function normalizeGamePayload(
  payload: Record<string, unknown>,
  countryLookup?: Map<number, string>
): NormalizedBasketballGame {
  const rawGame = asObj(payload.game) ?? payload;

  const countriesMap = new Map<number, string>(countryLookup);
  for (const c of asArr(payload.countries)) {
    const obj = asObj(c);
    const id = toInt(obj?.id);
    if (id !== null && obj?.name) {
      countriesMap.set(id, String(obj.name));
    }
  }

  const compCountryMap = new Map<number, number>();
  for (const comp of asArr(payload.competitions)) {
    const obj = asObj(comp);
    const id = toInt(obj?.id);
    const cId = toInt(obj?.countryId);
    if (id !== null && cId !== null) {
      compCountryMap.set(id, cId);
    }
  }

  const gameId = toInt(rawGame.id) ?? 0;
  const competitionId = toInt(rawGame.competitionId);
  const competitionName = String(
    rawGame.competitionDisplayName ??
      rawGame.competitionName ??
      asObj(rawGame.competition)?.name ??
      'Basquete'
  );

  const countryId =
    toInt(rawGame.countryId) ??
    (competitionId !== null ? compCountryMap.get(competitionId) ?? null : null);
  const country = String(
    rawGame.countryName ??
      (countryId !== null ? countriesMap.get(countryId) : undefined) ??
      asObj(rawGame.country)?.name ??
      'Internacional'
  );

  const { status, status_label } = mapStatus(rawGame);
  const periodFormat = inferPeriodFormat(competitionName);

  const stageCandidates = asArr(rawGame.stages)
    .map((s) => asObj(s))
    .filter((s): s is RawObj => s !== null);

  const isSummaryStage = (stage: RawObj): boolean => {
    const norm = normalizeLabel(String(stage.name ?? stage.shortName ?? ''));
    return (
      norm.includes('resultado parcial') ||
      norm === 'placar' ||
      norm.includes('score') ||
      norm.startsWith('total')
    );
  };

  // O payload real usa isLive/isCurrent (não isCurrentStage) e inclui uma
  // linha-resumo "Resultado Parcial"/"Placar" que deve ser ignorada.
  const currentStageObj =
    stageCandidates.find((s) => Boolean(s.isLive) && !isSummaryStage(s)) ??
    stageCandidates.find((s) => Boolean(s.isCurrent) && !isSummaryStage(s));

  const currentStage = currentStageObj
    ? String(currentStageObj.name ?? currentStageObj.shortName ?? '')
    : rawGame.stageName
      ? String(rawGame.stageName)
      : null;

  const clockRaw = String(
    rawGame.gameTimeDisplay ?? rawGame.gameTime ?? ''
  ).trim();
  const clock = clockRaw && clockRaw !== '-1' ? clockRaw : null;

  const homeComp = asObj(rawGame.homeCompetitor);
  const awayComp = asObj(rawGame.awayCompetitor);

  const homeTeam = normalizeTeam(rawGame, homeComp, 'home');
  const awayTeam = normalizeTeam(rawGame, awayComp, 'away');

  const anyMismatch = homeTeam.score_mismatch || awayTeam.score_mismatch;
  const teamStatuses = [homeTeam.integrity_status, awayTeam.integrity_status];
  const integrityStatus: IntegrityStatus = teamStatuses.includes('mismatch')
    ? 'mismatch'
    : teamStatuses.every((s) => s === 'ok')
      ? 'ok'
      : 'unverifiable';

  const marketOdds = extractMarketOdds(rawGame, payload);
  const venueObj = asObj(rawGame.venue ?? rawGame.stadium);
  const venueRaw = venueObj?.name ?? rawGame.venueName ?? rawGame.stadiumName;
  const venue =
    typeof venueRaw === 'string' && venueRaw.trim() ? venueRaw.trim() : null;

  return {
    game_id: gameId,
    competition_id: competitionId,
    competition_name: competitionName,
    country,
    venue,
    start_time: rawGame.startTime ? String(rawGame.startTime) : null,
    status,
    status_label,
    period_format: periodFormat,
    current_stage: currentStage || null,
    clock,
    home_team: homeTeam,
    away_team: awayTeam,
    score_mismatch: anyMismatch,
    integrity_warning: anyMismatch,
    integrity_status: integrityStatus,
    integrity_details: {
      home_official: homeTeam.score,
      home_reconstructed: homeTeam.reconstructed_points,
      home_delta: homeTeam.score_delta ?? null,
      away_official: awayTeam.score,
      away_reconstructed: awayTeam.reconstructed_points,
      away_delta: awayTeam.score_delta ?? null,
      integrity_codes: anyMismatch ? ['BOXSCORE_SCORE_MISMATCH'] : [],
      home_boxscore_source: homeTeam.boxscore_source,
      away_boxscore_source: awayTeam.boxscore_source,
      home_boxscore_complete: homeTeam.boxscore_complete,
      away_boxscore_complete: awayTeam.boxscore_complete,
      home_player_points_sum: homeTeam.player_points_sum,
      away_player_points_sum: awayTeam.player_points_sum,
    },
    market_odds: marketOdds,
  };
}

export function extractDiscoveryFrom365(payload: Record<string, unknown>): {
  games: DiscoveredGameSummary[];
  competitions: DiscoveredCompetition[];
} {
  const countriesArr = asArr(payload.countries);
  const countryMap = new Map<number, string>();
  for (const c of countriesArr) {
    const obj = asObj(c);
    const id = toInt(obj?.id);
    if (id !== null && obj?.name) {
      countryMap.set(id, String(obj.name));
    }
  }

  const compsArr = asArr(payload.competitions);
  const compMetaMap = new Map<
    number,
    { name: string; country: string; nameForUrl: string }
  >();
  for (const c of compsArr) {
    const obj = asObj(c);
    const id = toInt(obj?.id);
    if (id !== null) {
      const cCountryId = toInt(obj?.countryId);
      compMetaMap.set(id, {
        name: String(obj?.name ?? 'Basquete'),
        country:
          (cCountryId !== null ? countryMap.get(cCountryId) : undefined) ??
          'Internacional',
        nameForUrl: String(obj?.nameForURL ?? ''),
      });
    }
  }

  const rawGames = asArr(payload.games);
  const games: DiscoveredGameSummary[] = [];
  const compCounts = new Map<number, DiscoveredCompetition>();

  for (const item of rawGames) {
    const g = asObj(item);
    if (!g) continue;

    // Ensure basketball sportId=2 if present
    const sportId = toInt(g.sportId);
    if (sportId !== null && sportId !== 2) continue;

    const gameId = toInt(g.id);
    if (gameId === null) continue;

    const compId = toInt(g.competitionId);
    const compMeta = compId !== null ? compMetaMap.get(compId) : undefined;
    const competitionName = String(
      g.competitionDisplayName ?? compMeta?.name ?? 'Basquete'
    );
    const countryId = toInt(g.countryId);
    const country =
      (countryId !== null ? countryMap.get(countryId) : undefined) ??
      compMeta?.country ??
      'Internacional';
    const isProfessional = isProfessionalBasketballLeague(
      competitionName,
      compMeta?.nameForUrl
    );

    const { status, status_label } = mapStatus(g);
    const periodFormat = inferPeriodFormat(competitionName);
    const homeComp = asObj(g.homeCompetitor);
    const awayComp = asObj(g.awayCompetitor);

    const homeScoreRaw = toInt(homeComp?.score);
    const awayScoreRaw = toInt(awayComp?.score);

    const clockRaw = String(g.gameTimeDisplay ?? g.gameTime ?? '').trim();
    const clock = clockRaw && clockRaw !== '-1' ? clockRaw : null;

    const odds = extractMarketOdds(g, payload);

    games.push({
      game_id: gameId,
      competition_id: compId,
      competition_name: competitionName,
      country,
      is_professional: isProfessional,
      start_time: g.startTime ? String(g.startTime) : null,
      status,
      status_label,
      period_format: periodFormat,
      current_stage: g.stageName ? String(g.stageName) : null,
      clock,
      home_name: String(homeComp?.name ?? 'Mandante'),
      home_short_name: String(
        homeComp?.symbolicName ?? homeComp?.shortName ?? homeComp?.name ?? 'HOME'
      ),
      home_score: homeScoreRaw !== null && homeScoreRaw >= 0 ? homeScoreRaw : null,
      away_name: String(awayComp?.name ?? 'Visitante'),
      away_short_name: String(
        awayComp?.symbolicName ?? awayComp?.shortName ?? awayComp?.name ?? 'AWAY'
      ),
      away_score: awayScoreRaw !== null && awayScoreRaw >= 0 ? awayScoreRaw : null,
      total_line: odds.total_line,
      has_odds: Boolean(g.hasBets) || odds.total_line !== null,
      has_stats: Boolean(g.hasStats),
      has_lineups: Boolean(g.hasLineups),
      has_bets: Boolean(g.hasBets),
      has_play_by_play: Boolean(g.hasPointByPoint),
    });

    if (compId !== null) {
      const existing = compCounts.get(compId);
      if (existing) {
        existing.game_count += 1;
      } else {
        compCounts.set(compId, {
          id: compId,
          name: competitionName,
          country,
          game_count: 1,
          is_professional: isProfessional,
        });
      }
    }
  }

  const competitions = Array.from(compCounts.values()).sort(
    (a, b) => b.game_count - a.game_count
  );

  return { games, competitions };
}
