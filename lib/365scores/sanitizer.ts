import {
  sanitizeOrEnrichSeasonContext,
  type SnapshotSeasonContext,
} from './season-context';
import type {
  AltLinesStatus,
  BoxscoreSourceLabel,
  MarketSourceType,
  MlAvailabilityStatus,
  Q4DeltaDivergence,
  QuantitativeContext,
  SnapshotAltLinha,
  SnapshotDocument,
  SnapshotMetadados,
  SnapshotPayload,
  SnapshotPontosPorQuarto,
  SnapshotQuarterPair,
} from './snapshot';

type RawObj = Record<string, unknown>;

export type IntegrityGateStatus = 'PASS' | 'ENTRADA_BLOQUEADA' | 'UNVERIFIABLE';

export type IntegrityGateCode =
  | 'BOXSCORE_SCORE_MISMATCH'
  | 'SEASON_CONTEXT_MISSING_FALLBACK'
  | 'SOURCE_TEMPORAL_DRIFT';

export interface TeamIntegrityBreakdown {
  team: string;
  official: number | null;
  reconstructed: number | null;
  delta: number | null;
  fgm: number | null;
  three_pm: number | null;
  ftm: number | null;
  mismatch: boolean;
}

export interface SnapshotAuditSummary {
  status: IntegrityGateStatus;
  codes: IntegrityGateCode[];
  home: TeamIntegrityBreakdown;
  away: TeamIntegrityBreakdown;
}

export interface IntegrityGateReport {
  status: IntegrityGateStatus;
  codes: IntegrityGateCode[];
  warnings: IntegrityGateCode[];
  formula: string;
  home: TeamIntegrityBreakdown;
  away: TeamIntegrityBreakdown;
  strippedKeys: string[];
  s1?: SnapshotAuditSummary;
}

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
    if (!cleaned || cleaned === '-' || cleaned === '—') return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toInt(val: unknown): number | null {
  const n = toNum(val);
  return n !== null ? Math.round(n) : null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function computeVig(oddA: number | null, oddB: number | null): number | null {
  if (oddA === null || oddB === null || oddA <= 1 || oddB <= 1) return null;
  return round4(1 / oddA + 1 / oddB - 1);
}

function deriveFavoriteTeam(
  homeName: string,
  awayName: string,
  homeSpread: number | null
): string | null {
  if (homeSpread === null || !Number.isFinite(homeSpread) || homeSpread === 0) {
    return null;
  }
  return homeSpread < 0 ? homeName : awayName;
}

function sanitizeDivergences(raw: unknown): Q4DeltaDivergence[] | undefined {
  const arr = asArr(raw);
  if (arr.length === 0) return undefined;
  const out: Q4DeltaDivergence[] = [];
  for (const item of arr) {
    const obj = asObj(item);
    if (!obj) continue;
    const stat = typeof obj.stat === 'string' ? obj.stat : null;
    const team = typeof obj.team === 'string' ? obj.team : null;
    const s2_minus_s1 = toNum(obj.s2_minus_s1);
    const q4_stat = toNum(obj.q4_stat);
    const diff = toNum(obj.diff);
    if (stat && team && s2_minus_s1 !== null && q4_stat !== null && diff !== null) {
      out.push({
        stat,
        team,
        s2_minus_s1,
        q4_stat,
        diff,
        impacts_delta_poss: Boolean(obj.impacts_delta_poss),
      });
    }
  }
  return out.length > 0 ? out : undefined;
}

/**
 * Converte timestamps ISO ou strings "15/12 — 14:00" / "15/12/2026 14:00"
 * estritamente para "YYYY-MM-DD HH:MM" no fuso America/Fortaleza.
 */
export function normalizeDataHoraISO(rawValue: unknown): string {
  if (typeof rawValue !== 'string' || !rawValue.trim()) {
    return '—';
  }
  const str = rawValue.trim();

  // Já está no formato canônico YYYY-MM-DD HH:MM
  const alreadyIsoLike = str.match(/^(\d{4}-\d{2}-\d{2})[T\s](\d{2}:\d{2})/);
  if (alreadyIsoLike && !/[Zz]|[+-]\d{2}:?\d{2}$/.test(str)) {
    return `${alreadyIsoLike[1]} ${alreadyIsoLike[2]}`;
  }

  // Formato ISO com fuso ou offset -> converte para America/Fortaleza
  const parsedDate = new Date(str);
  if (!Number.isNaN(parsedDate.getTime()) && /^\d{4}-\d{2}-\d{2}T/.test(str)) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Fortaleza',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(parsedDate);
      const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
      const hour = get('hour') === '24' ? '00' : get('hour');
      return `${get('year')}-${get('month')}-${get('day')} ${hour}:${get('minute')}`;
    } catch {
      // fallback abaixo
    }
  }

  // Formato BR com ou sem ano: "15/12 — 14:00", "15/12 - 14:00", "15/12/2026 14:00"
  const brMatch = str.match(
    /^(\d{2})\/(\d{2})(?:\/(\d{4}))?\s*(?:—|-|às)?\s*(\d{2}):(\d{2})$/
  );
  if (brMatch) {
    const day = brMatch[1];
    const month = brMatch[2];
    const year = brMatch[3] ?? String(new Date().getFullYear());
    const hour = brMatch[4];
    const minute = brMatch[5];
    return `${year}-${month}-${day} ${hour}:${minute}`;
  }

  return str;
}

function parseMadeFromSplit(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.round(raw) : null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '—' || trimmed === '-') return null;
  const m = trimmed.match(/^(\d+)\s*[\/\-]/);
  if (m) return parseInt(m[1], 10);
  const single = toInt(trimmed);
  return single;
}

function splitMatchTeams(
  partida: string,
  placarObj: RawObj | null,
  fallbackHome?: string,
  fallbackAway?: string
): { home: string; away: string } {
  if (partida.includes(' vs ')) {
    const [h, ...rest] = partida.split(' vs ');
    const a = rest.join(' vs ').trim();
    if (h.trim() && a) {
      return { home: h.trim(), away: a };
    }
  }
  if (fallbackHome && fallbackAway) {
    return { home: fallbackHome, away: fallbackAway };
  }
  if (placarObj) {
    const teamKeys = Object.keys(placarObj).filter(
      (k) => k !== 'total_acumulado' && k !== 'total'
    );
    if (teamKeys.length >= 2) {
      return { home: teamKeys[0], away: teamKeys[1] };
    }
  }
  return { home: fallbackHome || 'Mandante', away: fallbackAway || 'Visitante' };
}

function sanitizeTeamStringMap(
  raw: unknown,
  home: string,
  away: string
): Record<string, string> {
  const obj = asObj(raw);
  const read = (key: string, altKey: string): string => {
    const v = obj?.[key] ?? obj?.[altKey];
    return typeof v === 'string' && v.trim() ? v.trim() : '—';
  };
  return {
    [home]: read(home, 'home'),
    [away]: read(away, 'away'),
  };
}

function sanitizeTeamNumberMap(
  raw: unknown,
  home: string,
  away: string
): Record<string, number | null> {
  const obj = asObj(raw);
  const hVal = toNum(obj?.[home] ?? obj?.home);
  const aVal = toNum(obj?.[away] ?? obj?.away);
  return {
    [home]: hVal,
    [away]: aVal,
  };
}

function sanitizeOptionalTeamNumberMap(
  raw: unknown,
  home: string,
  away: string
): Record<string, number | null> | undefined {
  const obj = asObj(raw);
  if (!obj) return undefined;
  const hVal = toNum(obj[home] ?? obj.home);
  const aVal = toNum(obj[away] ?? obj.away);
  if (hVal === null && aVal === null) return undefined;
  return {
    [home]: hVal,
    [away]: aVal,
  };
}

function sanitizeTeamIntMap(
  raw: unknown,
  home: string,
  away: string
): Record<string, number> {
  const obj = asObj(raw);
  return {
    [home]: toInt(obj?.[home] ?? obj?.home) ?? 0,
    [away]: toInt(obj?.[away] ?? obj?.away) ?? 0,
  };
}

function sanitizeBonusMap(
  raw: unknown,
  home: string,
  away: string
): Record<string, boolean> | undefined {
  const obj = asObj(raw);
  if (!obj) return undefined;
  const h = obj[home] ?? obj.home;
  const a = obj[away] ?? obj.away;
  if (typeof h === 'boolean' && typeof a === 'boolean') {
    return { [home]: h, [away]: a };
  }
  return undefined;
}

function sanitizeQuarterPair(raw: unknown): SnapshotQuarterPair {
  const obj = asObj(raw);
  return {
    home: toInt(obj?.home),
    away: toInt(obj?.away),
  };
}

function sanitizeSnapshotPayload(
  rawSnap: RawObj,
  home: string,
  away: string,
  quarterDuration: number,
  strippedKeys: string[],
  prefix: string
): SnapshotPayload {
  const trackExtra = (obj: RawObj | null, allowed: Set<string>, scope: string) => {
    if (!obj) return;
    for (const k of Object.keys(obj)) {
      if (!allowed.has(k)) {
        strippedKeys.push(`${scope}.${k}`);
      }
    }
  };

  trackExtra(
    rawSnap,
    new Set([
      'timestamp',
      'quarto',
      'tempo_restante_segundos',
      'tempo_restante_min',
      'tempo_decorrido_q4_min',
      'delta_seconds',
      'origem_captura',
      'captura_tardia',
      'origem_mercado',
      'mercado_observado_em',
      'posse_de_bola',
      'placar',
      'pontos_por_quarto',
      'parcial_q4',
      'mercado_odds',
      'estatisticas_boxscore',
      'estatisticas_quarto_4',
      'contexto_adicional',
    ]),
    prefix
  );

  const timestamp =
    typeof rawSnap.timestamp === 'string' && rawSnap.timestamp.trim()
      ? rawSnap.timestamp.trim()
      : null;

  const rawQuarter = toInt(rawSnap.quarto);
  const quarto =
    rawQuarter !== null && rawQuarter >= 1
      ? rawQuarter
      : prefix === 'snapshot_1_inicio_q4'
        ? 4
        : null;

  const rawRestante = toInt(rawSnap.tempo_restante_segundos);
  const tempoRestanteSeg = Math.max(
    0,
    rawRestante ?? (prefix === 'snapshot_1_inicio_q4' ? quarterDuration * 60 : 0)
  );
  const tempoRestanteMin = round2(tempoRestanteSeg / 60);

  // Antes do Q4 (quarto 1..3) ou em S1 (fim do Q3 / início Q4 cheio), minutos decorridos no Q4 são 0.
  const isPreQ4 = rawQuarter !== null && rawQuarter < 4;
  const isS1ZeroElapsed =
    prefix === 'snapshot_1_inicio_q4' &&
    (toNum(rawSnap.tempo_decorrido_q4_min) === 0 ||
      tempoRestanteSeg >= quarterDuration * 60);
  const tempoDecorridoQ4Min =
    isPreQ4 || isS1ZeroElapsed
      ? 0
      : round2(Math.max(0, quarterDuration - tempoRestanteMin));

  const deltaSecondsRaw = toInt(rawSnap.delta_seconds);
  const delta_seconds =
    deltaSecondsRaw !== null && deltaSecondsRaw >= 0 ? deltaSecondsRaw : undefined;

  const validOrigemCaptura = new Set([
    'live_lock',
    'official_q1_q3',
    'total_minus_q4',
    'pbp_q1_q3',
  ]);
  const origem_captura =
    typeof rawSnap.origem_captura === 'string' &&
    validOrigemCaptura.has(rawSnap.origem_captura)
      ? (rawSnap.origem_captura as SnapshotPayload['origem_captura'])
      : undefined;

  const captura_tardia =
    typeof rawSnap.captura_tardia === 'boolean'
      ? rawSnap.captura_tardia
      : undefined;

  const validMarketSources = new Set([
    'the_odds_api',
    '365scores_bets_lines',
    '365scores_feed',
    'indisponivel',
  ]);
  const origem_mercado =
    typeof rawSnap.origem_mercado === 'string' &&
    validMarketSources.has(rawSnap.origem_mercado)
      ? (rawSnap.origem_mercado as MarketSourceType)
      : undefined;

  const mercado_observado_em =
    rawSnap.mercado_observado_em !== undefined
      ? typeof rawSnap.mercado_observado_em === 'string' &&
        rawSnap.mercado_observado_em.trim()
        ? rawSnap.mercado_observado_em.trim()
        : null
      : undefined;

  const posseRaw = rawSnap.posse_de_bola;
  const posse_de_bola =
    typeof posseRaw === 'string' && posseRaw.trim() ? posseRaw.trim() : null;

  // Placar
  const rawPlacar = asObj(rawSnap.placar);
  const placarHome = toInt(rawPlacar?.[home] ?? rawPlacar?.home);
  const placarAway = toInt(rawPlacar?.[away] ?? rawPlacar?.away);
  const placarTotal =
    toInt(rawPlacar?.total_acumulado) ??
    (placarHome !== null && placarAway !== null ? placarHome + placarAway : null);

  const placar: Record<string, number | null> = {
    [home]: placarHome,
    [away]: placarAway,
    total_acumulado: placarTotal,
  };

  // Pontos por quarto
  const rawPq = asObj(rawSnap.pontos_por_quarto);
  const hasOt = Boolean(asObj(rawPq?.ot));
  const pontos_por_quarto: SnapshotPontosPorQuarto = {
    q1: sanitizeQuarterPair(rawPq?.q1),
    q2: sanitizeQuarterPair(rawPq?.q2),
    q3: sanitizeQuarterPair(rawPq?.q3),
    q4: sanitizeQuarterPair(rawPq?.q4),
    ...(hasOt ? { ot: sanitizeQuarterPair(rawPq?.ot) } : {}),
  };

  // Parcial Q4 + cálculo determinístico de ritmo
  const rawParcial = asObj(rawSnap.parcial_q4);
  const q4Home =
    toInt(rawParcial?.[home] ?? rawParcial?.home) ?? pontos_por_quarto.q4.home;
  const q4Away =
    toInt(rawParcial?.[away] ?? rawParcial?.away) ?? pontos_por_quarto.q4.away;
  const totalQ4 =
    toInt(rawParcial?.total_q4 ?? rawParcial?.total) ??
    (q4Home !== null || q4Away !== null ? (q4Home ?? 0) + (q4Away ?? 0) : null);

  const minutosDecorridosQ4 = tempoDecorridoQ4Min;
  const ritmoQ4PtsMin =
    minutosDecorridosQ4 > 0 && totalQ4 !== null
      ? round2(totalQ4 / minutosDecorridosQ4)
      : null;

  const parcial_q4: SnapshotPayload['parcial_q4'] = {
    [home]: q4Home,
    [away]: q4Away,
    total: totalQ4,
    total_q4: totalQ4,
    minutos_decorridos_q4: minutosDecorridosQ4,
    ritmo_q4_pts_min: ritmoQ4PtsMin,
  };

  // Mercado de Odds (principal + vig + ML + linhas alternativas)
  const rawOdds = asObj(rawSnap.mercado_odds);
  trackExtra(
    rawOdds,
    new Set([
      'linha_total_principal',
      'odd_over_principal',
      'odd_under_principal',
      'vig_principal',
      'spread_live',
      'handicap_favorito',
      'odd_ml_favorito',
      'odd_ml_azao',
      'vig_ml',
      'ml_availability_status',
      'linhas_alternativas_total',
      'linhas_alternativas_total_status',
    ]),
    `${prefix}.mercado_odds`
  );

  const mainLine = toNum(rawOdds?.linha_total_principal);
  const oddOver = toNum(rawOdds?.odd_over_principal);
  const oddUnder = toNum(rawOdds?.odd_under_principal);
  const vigPrincipal = toNum(rawOdds?.vig_principal) ?? computeVig(oddOver, oddUnder);

  const altSeen = new Set<number>();
  const linhas_alternativas_total: SnapshotAltLinha[] = [];
  for (const item of asArr(rawOdds?.linhas_alternativas_total)) {
    const obj = asObj(item);
    if (!obj) continue;
    const linha = toNum(obj.linha ?? obj.line);
    const over = toNum(obj.over ?? obj.over_odds);
    const under = toNum(obj.under ?? obj.under_odds);
    if (
      linha !== null &&
      linha !== mainLine &&
      !altSeen.has(linha) &&
      over !== null &&
      under !== null
    ) {
      altSeen.add(linha);
      linhas_alternativas_total.push({ linha, over, under });
    }
  }
  linhas_alternativas_total.sort((a, b) => a.linha - b.linha);

  const handicapFav =
    typeof rawOdds?.handicap_favorito === 'string' &&
    rawOdds.handicap_favorito.trim()
      ? rawOdds.handicap_favorito.trim()
      : null;

  const oddMlFav = toNum(rawOdds?.odd_ml_favorito);
  const oddMlDog = toNum(rawOdds?.odd_ml_azao);
  const vigMl = toNum(rawOdds?.vig_ml) ?? computeVig(oddMlFav, oddMlDog);
  const rawMlStatus = String(rawOdds?.ml_availability_status ?? '');
  const ml_availability_status: MlAvailabilityStatus =
    rawMlStatus === 'OK' || rawMlStatus === 'PARTIAL' || rawMlStatus === 'UNAVAILABLE'
      ? rawMlStatus
      : oddMlFav !== null && oddMlDog !== null
        ? 'OK'
        : oddMlFav !== null || oddMlDog !== null
          ? 'PARTIAL'
          : 'UNAVAILABLE';

  const linhas_alternativas_total_status: AltLinesStatus =
    linhas_alternativas_total.length > 0 ? 'OK' : 'EMPTY_NO_TWO_SIDED_LINES';

  const mercado_odds: SnapshotPayload['mercado_odds'] = {
    linha_total_principal: mainLine,
    odd_over_principal: oddOver,
    odd_under_principal: oddUnder,
    vig_principal: vigPrincipal,
    spread_live: toNum(rawOdds?.spread_live),
    handicap_favorito: handicapFav,
    odd_ml_favorito: oddMlFav,
    odd_ml_azao: oddMlDog,
    vig_ml: vigMl,
    ml_availability_status,
    linhas_alternativas_total,
    linhas_alternativas_total_status,
  };

  // Estatísticas Boxscore (rebotes_ofensivos obrigatoriamente antes de rebotes_defensivos)
  const rawBox = asObj(rawSnap.estatisticas_boxscore);
  trackExtra(
    rawBox,
    new Set([
      'fg',
      '3fg',
      'ft',
      'rebotes',
      'rebotes_ofensivos',
      'rebotes_defensivos',
      'assistencias',
      'turnovers',
      'steals',
      'blocks',
      'personal_fouls',
      'bonus',
      'team_fouls_q4',
      'second_chance_points',
      'points_in_paint',
      'fastbreak_points',
      'points_off_turnovers',
      'maior_vantagem_pts',
      'technical_fouls',
      'flagrant_fouls',
      // Legacy PT-BR aliases accepted cleanly during sanitization
      'pontos_segunda_chance',
      'pontos_no_garrafao',
      'pontos_contra_ataque',
      'pontos_pos_turnovers',
      'faltas_tecnicas',
      'faltas_flagrantes',
      'boxscore_source',
      'pbp_source',
      'bonus_source',
      's2_s1_vs_q4_stat_auditavel',
      'pbp_correction_detected',
      'q4_delta_divergences',
      'q4_rebound_physics_auditavel',
    ]),
    `${prefix}.estatisticas_boxscore`
  );

  const bonus = sanitizeBonusMap(rawBox?.bonus, home, away);
  const teamFoulsBox = sanitizeOptionalTeamNumberMap(rawBox?.team_fouls_q4, home, away);

  const secondChance = sanitizeOptionalTeamNumberMap(
    rawBox?.second_chance_points ?? rawBox?.pontos_segunda_chance,
    home,
    away
  );
  const pointsInPaint = sanitizeOptionalTeamNumberMap(
    rawBox?.points_in_paint ?? rawBox?.pontos_no_garrafao,
    home,
    away
  );
  const fastbreakPoints = sanitizeOptionalTeamNumberMap(
    rawBox?.fastbreak_points ?? rawBox?.pontos_contra_ataque,
    home,
    away
  );
  const pointsOffTurnovers = sanitizeOptionalTeamNumberMap(
    rawBox?.points_off_turnovers ?? rawBox?.pontos_pos_turnovers,
    home,
    away
  );
  const biggestLeadPts = sanitizeOptionalTeamNumberMap(
    rawBox?.maior_vantagem_pts,
    home,
    away
  );
  const technicalFouls = sanitizeOptionalTeamNumberMap(
    rawBox?.technical_fouls ?? rawBox?.faltas_tecnicas,
    home,
    away
  );
  const flagrantFouls = sanitizeOptionalTeamNumberMap(
    rawBox?.flagrant_fouls ?? rawBox?.faltas_flagrantes,
    home,
    away
  );

  const validBoxSources = new Set([
    '365scores_team',
    '365scores_players',
    'official_q1_q3',
    'total_minus_q4',
    'pbp_q1_q3',
    'unavailable',
  ]);
  const boxscore_source =
    typeof rawBox?.boxscore_source === 'string' &&
    validBoxSources.has(rawBox.boxscore_source)
      ? (rawBox.boxscore_source as BoxscoreSourceLabel)
      : undefined;

  const pbp_source: '365scores_pbp' | 'unavailable' | undefined =
    rawBox?.pbp_source === '365scores_pbp' || rawBox?.pbp_source === 'unavailable'
      ? rawBox.pbp_source
      : undefined;

  const bonus_source: '365scores_feed' | 'calculated_pbp' | undefined =
    rawBox?.bonus_source === '365scores_feed' ||
    rawBox?.bonus_source === 'calculated_pbp'
      ? rawBox.bonus_source
      : undefined;

  const s2_s1_vs_q4_stat_auditavel =
    typeof rawBox?.s2_s1_vs_q4_stat_auditavel === 'boolean'
      ? rawBox.s2_s1_vs_q4_stat_auditavel
      : undefined;

  const pbp_correction_detected =
    typeof rawBox?.pbp_correction_detected === 'boolean'
      ? rawBox.pbp_correction_detected
      : undefined;

  const q4_delta_divergences = sanitizeDivergences(rawBox?.q4_delta_divergences);

  const q4_rebound_physics_auditavel =
    typeof rawBox?.q4_rebound_physics_auditavel === 'boolean'
      ? rawBox.q4_rebound_physics_auditavel
      : undefined;

  const estatisticas_boxscore: SnapshotPayload['estatisticas_boxscore'] = {
    fg: sanitizeTeamStringMap(rawBox?.fg, home, away),
    '3fg': sanitizeTeamStringMap(rawBox?.['3fg'], home, away),
    ft: sanitizeTeamStringMap(rawBox?.ft, home, away),
    rebotes: sanitizeTeamNumberMap(rawBox?.rebotes, home, away),
    rebotes_ofensivos: sanitizeTeamNumberMap(rawBox?.rebotes_ofensivos, home, away),
    rebotes_defensivos: sanitizeTeamNumberMap(rawBox?.rebotes_defensivos, home, away),
    assistencias: sanitizeTeamNumberMap(rawBox?.assistencias, home, away),
    turnovers: sanitizeTeamNumberMap(rawBox?.turnovers, home, away),
    steals: sanitizeTeamNumberMap(rawBox?.steals, home, away),
    blocks: sanitizeTeamNumberMap(rawBox?.blocks, home, away),
    personal_fouls: sanitizeTeamNumberMap(rawBox?.personal_fouls, home, away),
    ...(bonus ? { bonus } : {}),
    ...(teamFoulsBox ? { team_fouls_q4: teamFoulsBox } : {}),
    ...(secondChance ? { second_chance_points: secondChance } : {}),
    ...(pointsInPaint ? { points_in_paint: pointsInPaint } : {}),
    ...(fastbreakPoints ? { fastbreak_points: fastbreakPoints } : {}),
    ...(pointsOffTurnovers ? { points_off_turnovers: pointsOffTurnovers } : {}),
    ...(biggestLeadPts ? { maior_vantagem_pts: biggestLeadPts } : {}),
    ...(technicalFouls ? { technical_fouls: technicalFouls } : {}),
    ...(flagrantFouls ? { flagrant_fouls: flagrantFouls } : {}),
    ...(boxscore_source ? { boxscore_source } : {}),
    ...(pbp_source ? { pbp_source } : {}),
    ...(bonus_source ? { bonus_source } : {}),
    ...(s2_s1_vs_q4_stat_auditavel !== undefined ? { s2_s1_vs_q4_stat_auditavel } : {}),
    ...(pbp_correction_detected !== undefined ? { pbp_correction_detected } : {}),
    ...(q4_delta_divergences ? { q4_delta_divergences } : {}),
    ...(q4_rebound_physics_auditavel !== undefined ? { q4_rebound_physics_auditavel } : {}),
  };

  // Estatísticas Quarto 4 opcionais (whitelisted)
  const rawQ4Stats = asObj(rawSnap.estatisticas_quarto_4);
  const q4SecondChance = rawQ4Stats
    ? sanitizeOptionalTeamNumberMap(
        rawQ4Stats.second_chance_points ?? rawQ4Stats.pontos_segunda_chance,
        home,
        away
      )
    : undefined;
  const q4Paint = rawQ4Stats
    ? sanitizeOptionalTeamNumberMap(
        rawQ4Stats.points_in_paint ?? rawQ4Stats.pontos_no_garrafao,
        home,
        away
      )
    : undefined;
  const q4FastBreak = rawQ4Stats
    ? sanitizeOptionalTeamNumberMap(
        rawQ4Stats.fastbreak_points ?? rawQ4Stats.pontos_contra_ataque,
        home,
        away
      )
    : undefined;
  const q4OffTo = rawQ4Stats
    ? sanitizeOptionalTeamNumberMap(
        rawQ4Stats.points_off_turnovers ?? rawQ4Stats.pontos_pos_turnovers,
        home,
        away
      )
    : undefined;
  const q4BiggestLead = rawQ4Stats
    ? sanitizeOptionalTeamNumberMap(rawQ4Stats.maior_vantagem_pts, home, away)
    : undefined;
  const q4Tech = rawQ4Stats
    ? sanitizeOptionalTeamNumberMap(
        rawQ4Stats.technical_fouls ?? rawQ4Stats.faltas_tecnicas,
        home,
        away
      )
    : undefined;
  const q4TechQ4 = rawQ4Stats
    ? sanitizeOptionalTeamNumberMap(rawQ4Stats.technical_fouls_q4, home, away)
    : undefined;
  const q4Flag = rawQ4Stats
    ? sanitizeOptionalTeamNumberMap(
        rawQ4Stats.flagrant_fouls ?? rawQ4Stats.faltas_flagrantes,
        home,
        away
      )
    : undefined;
  const q4FlagQ4 = rawQ4Stats
    ? sanitizeOptionalTeamNumberMap(rawQ4Stats.flagrant_fouls_q4, home, away)
    : undefined;

  const estatisticas_quarto_4: SnapshotPayload['estatisticas_quarto_4'] =
    rawQ4Stats
      ? {
          fg: sanitizeTeamStringMap(rawQ4Stats.fg, home, away),
          '2pt': sanitizeTeamStringMap(rawQ4Stats['2pt'], home, away),
          '3fg': sanitizeTeamStringMap(rawQ4Stats['3fg'], home, away),
          ft: sanitizeTeamStringMap(rawQ4Stats.ft, home, away),
          rebotes: sanitizeTeamIntMap(rawQ4Stats.rebotes, home, away),
          rebotes_ofensivos: sanitizeTeamIntMap(
            rawQ4Stats.rebotes_ofensivos,
            home,
            away
          ),
          rebotes_defensivos: sanitizeTeamIntMap(
            rawQ4Stats.rebotes_defensivos,
            home,
            away
          ),
          assistencias: sanitizeTeamIntMap(rawQ4Stats.assistencias, home, away),
          steals: sanitizeTeamIntMap(rawQ4Stats.steals, home, away),
          blocks: sanitizeTeamIntMap(rawQ4Stats.blocks, home, away),
          turnovers: sanitizeTeamIntMap(rawQ4Stats.turnovers, home, away),
          personal_fouls: sanitizeTeamIntMap(
            rawQ4Stats.personal_fouls,
            home,
            away
          ),
          ...(asObj(rawQ4Stats.personal_fouls_q4)
            ? {
                personal_fouls_q4: sanitizeTeamIntMap(
                  rawQ4Stats.personal_fouls_q4,
                  home,
                  away
                ),
              }
            : {}),
          ...(asObj(rawQ4Stats.team_fouls_q4)
            ? {
                team_fouls_q4: sanitizeTeamIntMap(
                  rawQ4Stats.team_fouls_q4,
                  home,
                  away
                ),
              }
            : {}),
          tempos_limite: sanitizeTeamIntMap(
            rawQ4Stats.tempos_limite,
            home,
            away
          ),
          ...(q4SecondChance ? { second_chance_points: q4SecondChance } : {}),
          ...(q4Paint ? { points_in_paint: q4Paint } : {}),
          ...(q4FastBreak ? { fastbreak_points: q4FastBreak } : {}),
          ...(q4OffTo ? { points_off_turnovers: q4OffTo } : {}),
          ...(q4BiggestLead ? { maior_vantagem_pts: q4BiggestLead } : {}),
          ...(q4Tech ? { technical_fouls: q4Tech } : {}),
          ...(q4TechQ4 ? { technical_fouls_q4: q4TechQ4 } : {}),
          ...(q4Flag ? { flagrant_fouls: q4Flag } : {}),
          ...(q4FlagQ4 ? { flagrant_fouls_q4: q4FlagQ4 } : {}),
        }
      : undefined;

  const rawCtx = asObj(rawSnap.contexto_adicional);
  const contexto_adicional: SnapshotPayload['contexto_adicional'] = rawCtx
    ? {
        ...(asObj(rawCtx.probabilidade_vitoria)
          ? {
              probabilidade_vitoria: sanitizeTeamStringMap(
                rawCtx.probabilidade_vitoria,
                home,
                away
              ),
            }
          : {}),
        ...(rawCtx.corrida_ativa !== undefined
          ? {
              corrida_ativa:
                typeof rawCtx.corrida_ativa === 'string'
                  ? rawCtx.corrida_ativa
                  : null,
            }
          : {}),
        ...(asObj(rawCtx.maior_vantagem)
          ? {
              maior_vantagem: sanitizeTeamStringMap(
                rawCtx.maior_vantagem,
                home,
                away
              ),
            }
          : {}),
        ...(toInt(rawCtx.trocas_de_lideranca) !== null
          ? {
              trocas_de_lideranca: toInt(rawCtx.trocas_de_lideranca) ?? 0,
            }
          : {}),
      }
    : undefined;

  return {
    timestamp,
    quarto,
    tempo_restante_segundos: tempoRestanteSeg,
    tempo_restante_min: tempoRestanteMin,
    tempo_decorrido_q4_min: tempoDecorridoQ4Min,
    ...(delta_seconds !== undefined ? { delta_seconds } : {}),
    ...(origem_captura ? { origem_captura } : {}),
    ...(captura_tardia !== undefined ? { captura_tardia } : {}),
    ...(origem_mercado ? { origem_mercado } : {}),
    ...(mercado_observado_em !== undefined ? { mercado_observado_em } : {}),
    posse_de_bola,
    placar,
    pontos_por_quarto,
    parcial_q4,
    mercado_odds,
    estatisticas_boxscore,
    ...(estatisticas_quarto_4 ? { estatisticas_quarto_4 } : {}),
    ...(contexto_adicional ? { contexto_adicional } : {}),
  };
}

/**
 * Executa a invariante aritmética do motor em `snapshot_2_meio_q4`:
 * ((FGM - 3PM) * 2) + (3PM * 3) + FTM == placar[time]
 * (equivalente a (2 * FGM) + 3PM + FTM == placar[time]).
 */
export function validateSnapshotIntegrity(
  doc: SnapshotDocument,
  strippedKeys: string[] = []
): IntegrityGateReport {
  const auditPayload = (snap: SnapshotPayload): SnapshotAuditSummary => {
    const { home, away } = splitMatchTeams(
      doc.metadados.partida,
      snap.placar as RawObj
    );

    const inspectTeam = (team: string): TeamIntegrityBreakdown => {
      const official = toInt(snap.placar?.[team]);
      const fgm = parseMadeFromSplit(snap.estatisticas_boxscore?.fg?.[team]);
      const three_pm = parseMadeFromSplit(
        snap.estatisticas_boxscore?.['3fg']?.[team]
      );
      const ftm = parseMadeFromSplit(snap.estatisticas_boxscore?.ft?.[team]);

      const reconstructed =
        fgm !== null && three_pm !== null && ftm !== null
          ? 2 * (fgm - three_pm) + 3 * three_pm + ftm
          : null;

      const delta =
        official !== null && reconstructed !== null
          ? reconstructed - official
          : null;

      const mismatch = delta !== null && delta !== 0;

      return {
        team,
        official,
        reconstructed,
        delta,
        fgm,
        three_pm,
        ftm,
        mismatch,
      };
    };

    const homeAudit = inspectTeam(home);
    const awayAudit = inspectTeam(away);
    const codes: IntegrityGateCode[] = [];
    if (homeAudit.mismatch || awayAudit.mismatch) {
      codes.push('BOXSCORE_SCORE_MISMATCH');
    }

    let status: IntegrityGateStatus = 'PASS';
    if (codes.includes('BOXSCORE_SCORE_MISMATCH')) {
      status = 'ENTRADA_BLOQUEADA';
    } else if (
      homeAudit.reconstructed === null ||
      awayAudit.reconstructed === null ||
      homeAudit.official === null ||
      awayAudit.official === null
    ) {
      status = 'UNVERIFIABLE';
    }

    return { status, codes, home: homeAudit, away: awayAudit };
  };

  const s2Audit = auditPayload(doc.snapshot_2_meio_q4);
  const s1Audit = doc.snapshot_1_inicio_q4
    ? auditPayload(doc.snapshot_1_inicio_q4)
    : undefined;

  const { home, away } = splitMatchTeams(
    doc.metadados.partida,
    doc.snapshot_2_meio_q4.placar as RawObj
  );

  const warnings: IntegrityGateCode[] = [];
  const sc = doc.season_context;
  const hasSeasonContext =
    sc &&
    sc.team_a &&
    typeof sc.team_a.ppg === 'number' &&
    typeof sc.team_a.points_allowed_per_game === 'number' &&
    sc.team_b &&
    typeof sc.team_b.ppg === 'number' &&
    typeof sc.team_b.points_allowed_per_game === 'number';

  if (!hasSeasonContext) {
    warnings.push('SEASON_CONTEXT_MISSING_FALLBACK');
  }

  return {
    status: s2Audit.status,
    codes: s2Audit.codes,
    warnings,
    formula: '((FGM - 3PM) * 2) + (3PM * 3) + FTM = Placar',
    home: s2Audit.home,
    away: s2Audit.away,
    strippedKeys,
    ...(s1Audit ? { s1: s1Audit } : {}),
  };
}

export interface SanitizeOptions {
  homeName?: string;
  awayName?: string;
  startTimeIso?: string | null;
  country?: string;
}

/**
 * Schema Sanitizer estrito: aplica whitelist de chaves por bloco,
 * padroniza data_hora em "YYYY-MM-DD HH:MM", calcula tempo/ritmo deterministicamente,
 * garante tipagem null explícita na raiz e executa o Gate de Integridade.
 */
export function sanitizeAndValidateSnapshot(
  rawInput: unknown,
  options: SanitizeOptions = {}
): { document: SnapshotDocument; report: IntegrityGateReport } {
  const root = asObj(rawInput) ?? {};
  const strippedKeys: string[] = [];

  const allowedRoot = new Set([
    'metadados',
    'linha_total_pregame',
    'spread_pregame',
    'quantitative_context',
    'season_context',
    'snapshot_1_inicio_q4',
    'snapshot_2_meio_q4',
  ]);
  for (const k of Object.keys(root)) {
    if (!allowedRoot.has(k)) {
      strippedKeys.push(`raiz.${k}`);
    }
  }

  const rawMeta = asObj(root.metadados) ?? {};
  const allowedMeta = new Set([
    'game_id',
    'partida',
    'home',
    'away',
    'liga',
    'competicao',
    'ginasio',
    'data_hora',
    'duracao_real_quarto',
    'pace_base_min',
    'pace_base_min_source',
    'ppg_padrao_liga',
    'season_baseline_por_equipe',
  ]);
  for (const k of Object.keys(rawMeta)) {
    if (!allowedMeta.has(k)) {
      strippedKeys.push(`metadados.${k}`);
    }
  }

  const rawS2 = asObj(root.snapshot_2_meio_q4) ?? {};
  const rawS1 = asObj(root.snapshot_1_inicio_q4);

  const metaHome =
    typeof rawMeta.home === 'string' && rawMeta.home.trim()
      ? rawMeta.home.trim()
      : options.homeName;
  const metaAway =
    typeof rawMeta.away === 'string' && rawMeta.away.trim()
      ? rawMeta.away.trim()
      : options.awayName;

  const rawPartida =
    typeof rawMeta.partida === 'string' && rawMeta.partida.trim()
      ? rawMeta.partida.trim()
      : metaHome && metaAway
        ? `${metaHome} vs ${metaAway}`
        : 'Mandante vs Visitante';

  const { home, away } = splitMatchTeams(
    rawPartida,
    asObj(rawS2.placar),
    metaHome,
    metaAway
  );

  const duracaoRealQuarto =
    toInt(rawMeta.duracao_real_quarto) === 12 ? 12 : 10;

  const competicao =
    typeof rawMeta.competicao === 'string' && rawMeta.competicao.trim()
      ? rawMeta.competicao.trim()
      : typeof rawMeta.liga === 'string' && rawMeta.liga.trim()
        ? rawMeta.liga.trim()
        : 'Basquete';

  const liga =
    typeof rawMeta.liga === 'string' && rawMeta.liga.trim()
      ? rawMeta.liga.trim()
      : competicao;

  const dataHora = options.startTimeIso
    ? normalizeDataHoraISO(options.startTimeIso)
    : normalizeDataHoraISO(rawMeta.data_hora);

  const ginasio =
    typeof rawMeta.ginasio === 'string' && rawMeta.ginasio.trim()
      ? rawMeta.ginasio.trim()
      : null;

  const rawGameId = rawMeta.game_id;
  const game_id: string | null =
    typeof rawGameId === 'number' && Number.isFinite(rawGameId) && rawGameId > 0
      ? String(rawGameId)
      : typeof rawGameId === 'string' && rawGameId.trim()
        ? rawGameId.trim()
        : null;

  const linhaTotalPregame = toNum(root.linha_total_pregame);
  const spreadPregame = toNum(root.spread_pregame);

  const snapshot_2_meio_q4 = sanitizeSnapshotPayload(
    rawS2,
    home,
    away,
    duracaoRealQuarto,
    strippedKeys,
    'snapshot_2_meio_q4'
  );

  const snapshot_1_inicio_q4 = rawS1
    ? sanitizeSnapshotPayload(
        rawS1,
        home,
        away,
        duracaoRealQuarto,
        strippedKeys,
        'snapshot_1_inicio_q4'
      )
    : undefined;

  const season_context: SnapshotSeasonContext | null =
    sanitizeOrEnrichSeasonContext(
      root.season_context,
      competicao,
      home,
      away,
      options.country
    );

  const derivedSeasonBaseline = season_context
    ? round2(
        (season_context.team_a.ppg +
          season_context.team_a.points_allowed_per_game +
          season_context.team_b.ppg +
          season_context.team_b.points_allowed_per_game) /
          4
      )
    : toNum(rawMeta.season_baseline_por_equipe);

  const metadados: SnapshotMetadados = {
    game_id,
    partida: `${home} vs ${away}`,
    home,
    away,
    liga,
    competicao,
    ginasio,
    data_hora: dataHora,
    duracao_real_quarto: duracaoRealQuarto,
    pace_base_min: duracaoRealQuarto * 4,
    pace_base_min_source: 'derived_from_duracao_real_quarto',
    ppg_padrao_liga: toNum(rawMeta.ppg_padrao_liga) ?? 80,
    season_baseline_por_equipe: derivedSeasonBaseline,
  };

  // Garante que q4_rebound_physics_auditavel nunca fique true sem rebotes válidos em S1 e S2.
  if (
    snapshot_2_meio_q4.estatisticas_boxscore.q4_rebound_physics_auditavel === true
  ) {
    const s1Box = snapshot_1_inicio_q4?.estatisticas_boxscore;
    const s2Box = snapshot_2_meio_q4.estatisticas_boxscore;
    const hasCompleteReb = (box: SnapshotPayload['estatisticas_boxscore'] | undefined) =>
      Boolean(
        box &&
          typeof box.rebotes[home] === 'number' &&
          typeof box.rebotes[away] === 'number' &&
          typeof box.rebotes_ofensivos[home] === 'number' &&
          typeof box.rebotes_ofensivos[away] === 'number' &&
          typeof box.rebotes_defensivos[home] === 'number' &&
          typeof box.rebotes_defensivos[away] === 'number' &&
          box.rebotes[home] === (box.rebotes_ofensivos[home] as number) + (box.rebotes_defensivos[home] as number) &&
          box.rebotes[away] === (box.rebotes_ofensivos[away] as number) + (box.rebotes_defensivos[away] as number)
      );
    if (!hasCompleteReb(s1Box) || !hasCompleteReb(s2Box)) {
      snapshot_2_meio_q4.estatisticas_boxscore.q4_rebound_physics_auditavel = false;
    }
  }

  const handicapFavoritoPregame =
    spreadPregame !== null && Number.isFinite(spreadPregame) && spreadPregame !== 0
      ? `${spreadPregame < 0 ? home : away} -${Math.abs(Math.round(spreadPregame * 100) / 100)}`
      : null;

  const rawQuant = asObj(root.quantitative_context);
  const rawMarket = asObj(rawQuant?.market);
  const isScheduledMarket =
    rawMarket !== null &&
    rawMarket.linha_total_live === null &&
    snapshot_2_meio_q4.placar[home] === null &&
    snapshot_2_meio_q4.placar[away] === null;

  const quantitative_context: QuantitativeContext = {
    market: {
      linha_total_pregame: linhaTotalPregame,
      spread_pregame: spreadPregame,
      spread_pregame_team: deriveFavoriteTeam(home, away, spreadPregame),
      handicap_favorito_pregame: handicapFavoritoPregame,
      linha_total_live: isScheduledMarket
        ? null
        : (snapshot_2_meio_q4.mercado_odds.linha_total_principal ?? null),
      spread_live: snapshot_2_meio_q4.mercado_odds.spread_live ?? null,
      spread_live_team: deriveFavoriteTeam(
        home,
        away,
        snapshot_2_meio_q4.mercado_odds.spread_live ?? null
      ),
      handicap_favorito: snapshot_2_meio_q4.mercado_odds.handicap_favorito ?? null,
    },
    s1_boundary_status: !snapshot_1_inicio_q4
      ? snapshot_2_meio_q4.quarto !== null && snapshot_2_meio_q4.quarto >= 4
        ? 'UNAVAILABLE_NO_Q3_STATS'
        : 'MISSING_PRE_Q4'
      : snapshot_1_inicio_q4.captura_tardia
        ? 'RECONSTRUCTED'
        : 'OK',
    snapshot_timestamp:
      snapshot_2_meio_q4.timestamp ??
      (typeof rawQuant?.snapshot_timestamp === 'string'
        ? rawQuant.snapshot_timestamp
        : null),
  };

  const document: SnapshotDocument = {
    metadados,
    linha_total_pregame: linhaTotalPregame,
    spread_pregame: spreadPregame,
    quantitative_context,
    season_context,
    ...(snapshot_1_inicio_q4 ? { snapshot_1_inicio_q4 } : {}),
    snapshot_2_meio_q4,
  };

  const report = validateSnapshotIntegrity(document, strippedKeys);
  return { document, report };
}
