import { GoogleGenAI, Type } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import {
  sanitizeAndValidateSnapshot,
  type IntegrityGateReport,
} from '@/lib/365scores/sanitizer';
import {
  PARSER_SYSTEM_INSTRUCTION,
  SNAPSHOT_SYSTEM_INSTRUCTION,
} from '@/lib/prompts/templates';
import {
  consumeRateLimit,
  getClientKey,
  isAuthorizedRequest,
  pruneRateLimitBuckets,
} from '@/lib/rate-limit';

// Modelo configurável para não quebrar caso o nome mude no provedor.
const GEMINI_MODEL = process.env.GEMINI_MODEL ?? 'gemini-4-hydrogen';

// Evita payloads gigantes estourando o contexto do modelo.
const MAX_RAW_JSON_CHARS = 1_500_000;

let aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

const volumeSchema = {
  type: Type.OBJECT,
  properties: {
    FGM: { type: Type.INTEGER, nullable: true },
    FGA: { type: Type.INTEGER, nullable: true },
    '2PM': { type: Type.INTEGER, nullable: true },
    '2PA': { type: Type.INTEGER, nullable: true },
    '3PM': { type: Type.INTEGER, nullable: true },
    '3PA': { type: Type.INTEGER, nullable: true },
    FTM: { type: Type.INTEGER, nullable: true },
    FTA: { type: Type.INTEGER, nullable: true },
    OREB: { type: Type.INTEGER, nullable: true },
    DREB: { type: Type.INTEGER, nullable: true },
    REB: { type: Type.INTEGER, nullable: true },
    AST: { type: Type.INTEGER, nullable: true },
    TO: { type: Type.INTEGER, nullable: true },
    STL: { type: Type.INTEGER, nullable: true },
    BLK: { type: Type.INTEGER, nullable: true },
    PF: { type: Type.INTEGER, nullable: true },
    SECOND_CHANCE_PTS: { type: Type.INTEGER, nullable: true },
    PTS_IN_PAINT: { type: Type.INTEGER, nullable: true },
    FAST_BREAK_PTS: { type: Type.INTEGER, nullable: true },
    PTS_OFF_TO: { type: Type.INTEGER, nullable: true },
    BIGGEST_LEAD: { type: Type.INTEGER, nullable: true },
    TECH_FOULS: { type: Type.INTEGER, nullable: true },
    FLAGRANT_FOULS: { type: Type.INTEGER, nullable: true },
  },
  required: [
    'FGM',
    'FGA',
    '2PM',
    '2PA',
    '3PM',
    '3PA',
    'FTM',
    'FTA',
    'OREB',
    'DREB',
    'REB',
    'AST',
    'TO',
    'STL',
    'BLK',
    'PF',
    'SECOND_CHANCE_PTS',
    'PTS_IN_PAINT',
    'FAST_BREAK_PTS',
    'PTS_OFF_TO',
    'BIGGEST_LEAD',
    'TECH_FOULS',
    'FLAGRANT_FOULS',
  ],
};

const quarterSchema = {
  type: Type.OBJECT,
  properties: {
    Q1: { type: Type.INTEGER, nullable: true },
    Q2: { type: Type.INTEGER, nullable: true },
    Q3: { type: Type.INTEGER, nullable: true },
    Q4: { type: Type.INTEGER, nullable: true },
    OT: { type: Type.INTEGER, nullable: true },
  },
  required: ['Q1', 'Q2', 'Q3', 'Q4', 'OT'],
};

const teamSchema = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.INTEGER, nullable: true },
    name: { type: Type.STRING },
    short_name: { type: Type.STRING },
    score: { type: Type.INTEGER, nullable: true },
    reconstructed_points: { type: Type.INTEGER, nullable: true },
    quarter_scores: quarterSchema,
    boxscore_volume: volumeSchema,
  },
  required: [
    'id',
    'name',
    'short_name',
    'score',
    'reconstructed_points',
    'quarter_scores',
    'boxscore_volume',
  ],
};

function findPercentageKeys(obj: unknown, path = ''): string[] {
  const hits: string[] = [];
  if (!obj || typeof obj !== 'object') return hits;
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => {
      hits.push(...findPercentageKeys(item, `${path}[${idx}]`));
    });
    return hits;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const full = path ? `${path}.${k}` : k;
    const low = k.toLowerCase();
    if (
      low.includes('%') ||
      low.includes('pct') ||
      low.includes('percentage') ||
      low.includes('aproveitamento') ||
      low === 'efg' ||
      low === 'ts'
    ) {
      hits.push(full);
    }
    hits.push(...findPercentageKeys(v, full));
  }
  return hits;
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
      `parser:${getClientKey(req)}`,
      10,
      60_000
    );
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Limite de requisições excedido. Tente novamente em ${limit.retryAfterSeconds}s.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSeconds) },
        }
      );
    }

    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        {
          error:
            'Chave GEMINI_API_KEY não configurada no servidor. Verifique as configurações de Secrets.',
        },
        { status: 500 }
      );
    }

    const body = (await req.json()) as {
      rawJson?: unknown;
      format?: 'nba_volume' | 'snapshot_ptbr';
    };
    if (!body.rawJson) {
      return NextResponse.json(
        { error: 'Forneça o JSON bruto da partida no campo rawJson.' },
        { status: 400 }
      );
    }

    const format =
      body.format === 'snapshot_ptbr' ? 'snapshot_ptbr' : 'nba_volume';

    const jsonString =
      typeof body.rawJson === 'string'
        ? body.rawJson.trim()
        : JSON.stringify(body.rawJson);

    if (!jsonString) {
      return NextResponse.json(
        { error: 'O payload JSON está vazio.' },
        { status: 400 }
      );
    }

    if (jsonString.length > MAX_RAW_JSON_CHARS) {
      return NextResponse.json(
        {
          error: `Payload muito grande (${jsonString.length} caracteres). Limite: ${MAX_RAW_JSON_CHARS}. Envie apenas a partida, não a lista inteira.`,
        },
        { status: 413 }
      );
    }

    try {
      JSON.parse(jsonString);
    } catch {
      return NextResponse.json(
        { error: 'O texto informado não é um JSON válido.' },
        { status: 400 }
      );
    }

    const startedAt = Date.now();

    const response =
      format === 'snapshot_ptbr'
        ? await getAiClient().models.generateContent({
            model: GEMINI_MODEL,
            contents: `Converta o seguinte payload bruto para o formato limpo e auditável Snapshot JSON (com metadados.data_hora em YYYY-MM-DD HH:MM, metadados.game_id/home/away/ginasio/pace_base_min, quantitative_context e season_context { tipo, team_a, team_b } na raiz sem duplicatas equipe_a/equipe_b, vig_principal/ML em mercado_odds e chaves canônicas como second_chance_points/points_in_paint/fastbreak_points/points_off_turnovers; sem bookmaker/last_update e sem métricas inventadas):\n\n${jsonString}`,
            config: {
              systemInstruction: SNAPSHOT_SYSTEM_INSTRUCTION,
              responseMimeType: 'application/json',
            },
          })
        : await getAiClient().models.generateContent({
            model: GEMINI_MODEL,
            contents: `Normalize o seguinte JSON bruto do 365Scores para o formato universal NBA seguindo todas as regras:\n\n${jsonString}`,
            config: {
              systemInstruction: PARSER_SYSTEM_INSTRUCTION,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  game_id: { type: Type.INTEGER, nullable: true },
                  competition: { type: Type.STRING },
                  status: { type: Type.STRING },
                  period_format: { type: Type.STRING },
                  clock: { type: Type.STRING, nullable: true },
                  home: teamSchema,
                  away: teamSchema,
                  integrity_warning: { type: Type.BOOLEAN },
                  market_odds: {
                    type: Type.OBJECT,
                    properties: {
                      total_line: { type: Type.NUMBER, nullable: true },
                      alt_lines: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            line: { type: Type.NUMBER },
                            over_odds: { type: Type.NUMBER, nullable: true },
                            under_odds: { type: Type.NUMBER, nullable: true },
                          },
                          required: ['line'],
                        },
                      },
                    },
                    required: ['total_line', 'alt_lines'],
                  },
                },
                required: [
                  'game_id',
                  'competition',
                  'status',
                  'period_format',
                  'clock',
                  'home',
                  'away',
                  'integrity_warning',
                  'market_odds',
                ],
              },
            },
          });

    const text = (response.text ?? '').trim();
    if (!text) {
      return NextResponse.json(
        { error: 'O modelo retornou uma resposta vazia.' },
        { status: 502 }
      );
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        {
          error: 'O modelo retornou JSON malformado.',
          rawText: text.slice(0, 2000),
        },
        { status: 502 }
      );
    }

    let finalParsed: unknown = parsed;
    let integrityGate: IntegrityGateReport | null = null;

    if (format === 'snapshot_ptbr') {
      const hasShape =
        parsed.metadados &&
        typeof parsed.metadados === 'object' &&
        parsed.snapshot_2_meio_q4 &&
        typeof parsed.snapshot_2_meio_q4 === 'object';
      if (!hasShape) {
        return NextResponse.json(
          {
            error:
              'A resposta do modelo não contém metadados e snapshot_2_meio_q4.',
            rawText: text.slice(0, 2000),
          },
          { status: 502 }
        );
      }

      const sanitized = sanitizeAndValidateSnapshot(parsed);
      finalParsed = sanitized.document;
      integrityGate = sanitized.report;
    }

    const percentageKeys =
      format === 'nba_volume' ? findPercentageKeys(parsed) : [];

    return NextResponse.json({
      parsed: finalParsed,
      integrityGate,
      audit: {
        model: GEMINI_MODEL,
        format,
        latencyMs: Date.now() - startedAt,
        percentageKeysFound: percentageKeys,
        cleanVolumeOnly: percentageKeys.length === 0,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro ao executar Parser IA.';
    return NextResponse.json(
      { error: `Erro no Parser Universal (Gemini): ${message}` },
      { status: 500 }
    );
  }
}
