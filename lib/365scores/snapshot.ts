import type { NormalizedBasketballGame } from './types';

export interface SnapshotMetadados {
  partida: string;
  data_hora: string;
  liga: string;
  competicao: string;
  duracao_real_quarto: number;
  ppg_padrao_liga: number;
}

export interface SnapshotMercadoOdds {
  linha_total_principal: number | null;
  odd_over_principal: number | null;
  odd_under_principal: number | null;
  bookmaker: string | null;
  last_update: string | null;
  spread_live: number | null;
  handicap_favorito: string | null;
  linhas_alternativas_total: number[];
  linhas_4q_total?: number[];
}

export interface SnapshotPayload {
  tempo_decorrido_q4_min: string;
  tempo_restante_q4_min: string;
  tempo_decorrido_min: string;
  tempo_restante_min: string;
  placar: Record<string, number | null>;
  pontos_por_quarto: Record<string, number[]>;
  posse_de_bola?: string | null;
  mercado_odds: SnapshotMercadoOdds;
  estatisticas_boxscore: {
    fg: Record<string, string>;
    '3fg': Record<string, string>;
    ft: Record<string, string>;
    rebotes: Record<string, number | null>;
    rebotes_defensivos: Record<string, number | null>;
    rebotes_ofensivos: Record<string, number | null>;
    assistencias: Record<string, number | null>;
    turnovers: Record<string, number | null>;
    roubadas: Record<string, number | null>;
    tocos: Record<string, number | null>;
    faltas_pessoais: Record<string, number | null>;
  };
  estatisticas_quarto_4?: {
    gols_de_campo: Record<string, string>;
    arremessos_2pts: Record<string, string>;
    arremessos_3pts: Record<string, string>;
    lances_livres: Record<string, string>;
    rebotes: Record<string, number>;
    rebotes_ofensivos: Record<string, number>;
    rebotes_defensivos: Record<string, number>;
    assistencias: Record<string, number>;
    roubadas: Record<string, number>;
    tocos: Record<string, number>;
    turnovers: Record<string, number>;
    faltas: Record<string, number>;
    tempos_limite: Record<string, number>;
  };
  contexto_adicional?: {
    probabilidade_vitoria?: Record<string, string>;
    corrida_ativa?: string | null;
    maior_vantagem?: Record<string, string>;
    trocas_de_lideranca?: number;
  };
}

export interface SnapshotDocument {
  metadados: SnapshotMetadados;
  snapshot_atual: SnapshotPayload;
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
  if (made === null || att === null) return '0/0 (0%)';
  const pct = att > 0 ? ((made / att) * 100).toFixed(1).replace(/\.0$/, '') : '0';
  return `${made}/${att} (${pct}%)`;
}

function formatDateTimeBR(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    const parts = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Fortaleza',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
    return `${get('day')}/${get('month')} — ${get('hour')}:${get('minute')}`;
  } catch {
    return iso;
  }
}

function inferLeagueCode(competitionName: string): string {
  const clean = competitionName
    .replace(/^[^,]+,\s*/, '')
    .trim();
  return clean || competitionName;
}

function inferLeaguePpg(competitionName: string): number {
  const low = competitionName.toLowerCase();
  if (low.includes('wnba')) return 164;
  if (low.includes('nba') && !low.includes('wnba')) return 224;
  if (low.includes('g league') || low.includes('g-league')) return 226;
  if (low.includes('euroleague')) return 164;
  if (low.includes('nbb')) return 160;
  if (low.includes('cba')) return 208;
  if (low.includes('ncaa')) return 146;
  return 160;
}

function parseClockToMinutesDecimal(clock: string | null): number | null {
  if (!clock) return null;
  const m = clock.trim().match(/^(\d+):(\d{2})$/);
  if (!m) return null;
  const mins = parseInt(m[1], 10);
  const secs = parseInt(m[2], 10);
  if (!Number.isFinite(mins) || !Number.isFinite(secs)) return null;
  return Number(`${mins}.${String(secs).padStart(2, '0')}`);
}

function formatMinSec(totalSeconds: number): string {
  const clamped = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}.${String(s).padStart(2, '0')}`;
}

function computeClockMetrics(
  normalized: NormalizedBasketballGame,
  quarterDurationMin: number
) {
  const qSec = quarterDurationMin * 60;
  const totalSec = qSec * 4;

  const hs = normalized.home_team.quarter_scores;
  const completedQuarters =
    normalized.status === 'finished'
      ? 4
      : hs.Q4 !== null
        ? 3
        : hs.Q3 !== null
          ? 2
          : hs.Q2 !== null
            ? 1
            : 0;

  let qRemainingSec = normalized.status === 'finished' ? 0 : qSec;
  if (normalized.clock) {
    const m = normalized.clock.trim().match(/^(\d+):(\d{2})$/);
    if (m) {
      qRemainingSec = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    }
  }

  let currentQuarterIndex = completedQuarters + 1;
  const stageLow = (normalized.current_stage ?? '').toLowerCase();
  if (stageLow.includes('1') || stageLow.includes('q1')) currentQuarterIndex = 1;
  else if (stageLow.includes('2') || stageLow.includes('q2')) currentQuarterIndex = 2;
  else if (stageLow.includes('3') || stageLow.includes('q3')) currentQuarterIndex = 3;
  else if (stageLow.includes('4') || stageLow.includes('q4')) currentQuarterIndex = 4;

  if (normalized.status === 'scheduled') {
    return {
      tempo_decorrido_q4_min: '0.00',
      tempo_restante_q4_min: `${quarterDurationMin}.00`,
      tempo_decorrido_min: '0.00',
      tempo_restante_min: `${quarterDurationMin * 4}.00`,
    };
  }

  if (normalized.status === 'finished') {
    return {
      tempo_decorrido_q4_min: `${quarterDurationMin}.00`,
      tempo_restante_q4_min: '0.00',
      tempo_decorrido_min: `${quarterDurationMin * 4}.00`,
      tempo_restante_min: '0.00',
    };
  }

  const elapsedSecTotal =
    (Math.max(1, currentQuarterIndex) - 1) * qSec +
    Math.max(0, qSec - qRemainingSec);
  const remainingSecTotal = Math.max(0, totalSec - elapsedSecTotal);

  const inQ4 = currentQuarterIndex >= 4;
  const q4Elapsed = inQ4 ? Math.max(0, qSec - qRemainingSec) : 0;
  const q4Remaining = inQ4 ? qRemainingSec : qSec;

  return {
    tempo_decorrido_q4_min: formatMinSec(q4Elapsed),
    tempo_restante_q4_min: formatMinSec(q4Remaining),
    tempo_decorrido_min: formatMinSec(elapsedSecTotal),
    tempo_restante_min: formatMinSec(remainingSecTotal),
  };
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
  let handicap_favorito: string | null = null;
  const q4Lines = new Set<number>();
  let probabilidade_vitoria: Record<string, string> | undefined;

  if (!rawGame) {
    return { spread_live, handicap_favorito, linhas_4q_total: [] };
  }

  const bestOdds = asArr(rawGame.bestOdds);
  for (const item of bestOdds) {
    const obj = asObj(item);
    if (!obj) continue;
    const lt = asObj(obj.lineType);
    const ltName = String(lt?.name ?? obj.lineTypeName ?? '').toLowerCase();
    const ltId = Number(obj.lineTypeId ?? lt?.id ?? 0);

    if (ltName.includes('spread') || ltName.includes('handicap') || ltId === 35) {
      const internalVal = toNum(obj.internalOptionValue ?? obj.internalOption);
      if (internalVal !== null && spread_live === null) {
        spread_live = internalVal;
        const favTeam =
          internalVal < 0
            ? normalized.home_team.name
            : normalized.away_team.name;
        const absSpread = -Math.abs(internalVal);
        handicap_favorito = `${favTeam} ${absSpread}`;
      }
    }

    if (
      (ltName.includes('4') || ltName.includes('q4') || ltName.includes('quarto')) &&
      ltName.includes('total')
    ) {
      const val = toNum(obj.internalOptionValue ?? obj.internalOption);
      if (val !== null) q4Lines.add(val);
    }
  }

  if (handicap_favorito === null && typeof rawGame.spread === 'string' && rawGame.spread.trim()) {
    handicap_favorito = rawGame.spread.trim();
    const m = rawGame.spread.match(/([+-]?\d+(?:[.,]\d+)?)/);
    if (m) {
      spread_live = parseFloat(m[1].replace(',', '.'));
    }
  }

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
          [normalized.home_team.name]: `${Math.round(v0)}%`,
          [normalized.away_team.name]: `${Math.round(v1)}%`,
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

function analyzePlayByPlay(
  normalized: NormalizedBasketballGame,
  pbpPayload: Record<string, unknown> | null
): {
  posse_de_bola?: string | null;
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
          // Steal belongs to opponent if attached to turnover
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

  // Recent scoring run (last 10 scoring plays)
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

  const estatisticas_quarto_4 = hasQ4Events
    ? {
        gols_de_campo: {
          [homeName]: formatPct(q4.home.fgm, q4.home.fga),
          [awayName]: formatPct(q4.away.fgm, q4.away.fga),
        },
        arremessos_2pts: {
          [homeName]: formatPct(q4.home.p2m, q4.home.p2a),
          [awayName]: formatPct(q4.away.p2m, q4.away.p2a),
        },
        arremessos_3pts: {
          [homeName]: formatPct(q4.home.p3m, q4.home.p3a),
          [awayName]: formatPct(q4.away.p3m, q4.away.p3a),
        },
        lances_livres: {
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
        roubadas: {
          [homeName]: q4.home.stl,
          [awayName]: q4.away.stl,
        },
        tocos: {
          [homeName]: q4.home.blk,
          [awayName]: q4.away.blk,
        },
        turnovers: {
          [homeName]: q4.home.to,
          [awayName]: q4.away.to,
        },
        faltas: {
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
    estatisticas_quarto_4,
    contexto_adicional: {
      corrida_ativa,
      maior_vantagem: Object.keys(maior_vantagem).length > 0 ? maior_vantagem : undefined,
      trocas_de_lideranca: leadChanges,
    },
  };
}

export function buildSnapshotDocument(
  normalized: NormalizedBasketballGame,
  rawPayload?: Record<string, unknown> | null,
  pbpPayload?: Record<string, unknown> | null
): SnapshotDocument {
  const home = normalized.home_team;
  const away = normalized.away_team;
  const qDuration = normalized.period_format === '4x12' ? 12 : 10;

  const metadados: SnapshotMetadados = {
    partida: `${home.name} vs ${away.name}`,
    data_hora: formatDateTimeBR(normalized.start_time),
    liga: inferLeagueCode(normalized.competition_name),
    competicao: normalized.competition_name,
    duracao_real_quarto: qDuration,
    ppg_padrao_liga: inferLeaguePpg(normalized.competition_name),
  };

  const clockMetrics = computeClockMetrics(normalized, qDuration);
  const homeQuarters = [
    home.quarter_scores.Q1,
    home.quarter_scores.Q2,
    home.quarter_scores.Q3,
    home.quarter_scores.Q4,
    home.quarter_scores.OT,
  ].filter((v): v is number => v !== null);

  const awayQuarters = [
    away.quarter_scores.Q1,
    away.quarter_scores.Q2,
    away.quarter_scores.Q3,
    away.quarter_scores.Q4,
    away.quarter_scores.OT,
  ].filter((v): v is number => v !== null);

  const spreadAnd4Q = extractSpreadAnd4Q(normalized, rawPayload);
  const pbpInsights = analyzePlayByPlay(normalized, pbpPayload ?? null);

  const altLines = [
    ...(normalized.market_odds.total_line !== null
      ? [normalized.market_odds.total_line]
      : []),
    ...normalized.market_odds.alt_lines.map((a) => a.line),
  ].sort((a, b) => a - b);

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

  const snapshot_atual: SnapshotPayload = {
    ...clockMetrics,
    placar: {
      [home.name]: home.score,
      [away.name]: away.score,
      total_acumulado: totalAcumulado,
    },
    pontos_por_quarto: {
      [home.name]: homeQuarters,
      [away.name]: awayQuarters,
    },
    ...(pbpInsights.posse_de_bola !== undefined
      ? { posse_de_bola: pbpInsights.posse_de_bola }
      : {}),
    mercado_odds: {
      linha_total_principal:
        normalized.market_odds.linha_principal ?? normalized.market_odds.total_line,
      odd_over_principal:
        normalized.market_odds.odd_over ?? normalized.market_odds.over_odds,
      odd_under_principal:
        normalized.market_odds.odd_under ?? normalized.market_odds.under_odds,
      bookmaker: normalized.market_odds.bookmaker ?? null,
      last_update: normalized.market_odds.last_update ?? null,
      spread_live: spreadAnd4Q.spread_live,
      handicap_favorito: spreadAnd4Q.handicap_favorito,
      linhas_alternativas_total: Array.from(new Set(altLines)),
      ...(spreadAnd4Q.linhas_4q_total.length > 0
        ? { linhas_4q_total: spreadAnd4Q.linhas_4q_total }
        : {}),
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
      rebotes_defensivos: {
        [home.name]: hb.DREB,
        [away.name]: ab.DREB,
      },
      rebotes_ofensivos: {
        [home.name]: hb.OREB,
        [away.name]: ab.OREB,
      },
      assistencias: {
        [home.name]: hb.AST,
        [away.name]: ab.AST,
      },
      turnovers: {
        [home.name]: hb.TO,
        [away.name]: ab.TO,
      },
      roubadas: {
        [home.name]: hb.STL,
        [away.name]: ab.STL,
      },
      tocos: {
        [home.name]: hb.BLK,
        [away.name]: ab.BLK,
      },
      faltas_pessoais: {
        [home.name]: hb.PF,
        [away.name]: ab.PF,
      },
    },
    ...(pbpInsights.estatisticas_quarto_4
      ? { estatisticas_quarto_4: pbpInsights.estatisticas_quarto_4 }
      : {}),
    ...(contexto ? { contexto_adicional: contexto } : {}),
  };

  // Silence unused helper warning if clock decimal is needed in future
  void parseClockToMinutesDecimal;

  return {
    metadados,
    snapshot_atual,
  };
}
