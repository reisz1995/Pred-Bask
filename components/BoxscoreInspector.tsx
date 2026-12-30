'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Copy,
  Download,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { BoxscoreVolume, NormalizedBasketballGame } from '@/lib/365scores/types';
import { validateSnapshotIntegrity } from '@/lib/365scores/sanitizer';
import {
  composeSnapshotDocument,
  type RecordedSnapshots,
  type SnapshotDocument,
  type SnapshotPayload,
  type SnapshotS1Meta,
} from '@/lib/365scores/snapshot';
import type { FavoriteGame } from '@/types/favorite';
import { FavoriteButton } from './FavoriteButton';

export interface PregameAnchorInputs {
  linha_total_pregame: string;
  spread_pregame: string;
}

export function parseOptionalAnchor(raw: string): number | undefined {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

interface BoxscoreInspectorProps {
  game: NormalizedBasketballGame | null;
  snapshot: SnapshotDocument | null;
  s1Meta?: SnapshotS1Meta | null;
  rawPayload: unknown | null;
  isLoading: boolean;
  recorded: RecordedSnapshots;
  pregameAnchors: PregameAnchorInputs;
  onChangePregameAnchors: (gameId: number, next: PregameAnchorInputs) => void;
  onRefreshGame: (gameId: number) => Promise<SnapshotDocument | null>;
  onRecordSnapshot: (
    gameId: number,
    slot: 'snapshot_1_inicio_q4' | 'snapshot_2_meio_q4',
    payload: SnapshotPayload
  ) => void;
  onResetSnapshots: (gameId: number) => void;
  onSendToAiParser: (raw: unknown) => void;
  isFavorite?: boolean;
  onToggleFavorite?: (game: FavoriteGame) => void | Promise<void>;
}

/** A gravação de snapshots só faz sentido durante o 4º quarto ao vivo. */
function isFourthQuarterWindow(game: NormalizedBasketballGame): boolean {
  if (game.status !== 'live') return false;
  if (
    game.home_team.quarter_scores.Q4 !== null ||
    game.away_team.quarter_scores.Q4 !== null
  ) {
    return true;
  }
  const stage = (game.current_stage ?? '').toLowerCase();
  return (
    /q4/.test(stage) ||
    /4\s*(º|o|°)?.? quarto/.test(stage) ||
    /4th/.test(stage) ||
    /quarto\s*4/.test(stage)
  );
}

const VOLUME_STAT_ROWS: Array<{
  key: keyof BoxscoreVolume;
  label: string;
  description: string;
}> = [
  { key: 'FGM', label: 'FGM', description: 'Arremessos de quadra convertidos' },
  { key: 'FGA', label: 'FGA', description: 'Arremessos de quadra tentados' },
  { key: '2PM', label: '2PM', description: 'Bolas de 2 pontos convertidas' },
  { key: '2PA', label: '2PA', description: 'Bolas de 2 pontos tentadas' },
  { key: '3PM', label: '3PM', description: 'Bolas de 3 pontos convertidas' },
  { key: '3PA', label: '3PA', description: 'Bolas de 3 pontos tentadas' },
  { key: 'FTM', label: 'FTM', description: 'Lances livres convertidos' },
  { key: 'FTA', label: 'FTA', description: 'Lances livres tentados' },
  { key: 'OREB', label: 'OREB', description: 'Rebotes ofensivos' },
  { key: 'DREB', label: 'DREB', description: 'Rebotes defensivos' },
  { key: 'REB', label: 'REB', description: 'Rebotes totais' },
  { key: 'AST', label: 'AST', description: 'Assistências' },
  { key: 'TO', label: 'TO', description: 'Turnovers (perdas de bola)' },
  { key: 'STL', label: 'STL', description: 'Roubos de bola' },
  { key: 'BLK', label: 'BLK', description: 'Tocos / bloqueios' },
  { key: 'PF', label: 'PF', description: 'Faltas pessoais' },
  { key: 'SECOND_CHANCE_PTS', label: '2ND', description: 'Pontos de segunda chance' },
  { key: 'PTS_IN_PAINT', label: 'PITP', description: 'Pontos no garrafão' },
  { key: 'FAST_BREAK_PTS', label: 'FB', description: 'Pontos de contra-ataque' },
  { key: 'PTS_OFF_TO', label: 'POTO', description: 'Pontos pós turnovers' },
  { key: 'BIGGEST_LEAD', label: 'LEAD', description: 'Maior vantagem' },
  { key: 'TECH_FOULS', label: 'TECH', description: 'Faltas técnicas' },
  { key: 'FLAGRANT_FOULS', label: 'FLAG', description: 'Faltas flagrantes' },
];

export default function BoxscoreInspector({
  game,
  snapshot,
  s1Meta = null,
  rawPayload,
  isLoading,
  recorded,
  pregameAnchors,
  onChangePregameAnchors,
  onRefreshGame,
  onRecordSnapshot,
  onResetSnapshots,
  onSendToAiParser,
  isFavorite = false,
  onToggleFavorite,
}: BoxscoreInspectorProps) {
  const [jsonMode, setJsonMode] = useState<'snapshot' | 'normalized' | 'raw'>(
    'snapshot'
  );
  const [copied, setCopied] = useState(false);

  if (isLoading) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 space-y-6">
        <div className="h-6 w-64 bg-slate-100 rounded animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="h-32 bg-slate-100 rounded animate-pulse" />
          <div className="h-32 bg-slate-100 rounded animate-pulse" />
        </div>
        <div className="h-64 bg-slate-100 rounded animate-pulse" />
      </div>
    );
  }

  if (!game) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center max-w-xl mx-auto mt-8">
        <h2 className="text-lg font-semibold text-slate-900">
          Nenhuma partida selecionada
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Selecione ou inspecione qualquer partida na aba Coletor Multi-Ligas
          para visualizar as parciais Q1–Q4/OT, o boxscore de volume, a checagem
          matemática de placar e gerar o JSON no seu formato de Snapshot.
        </p>
      </div>
    );
  }

  const gameRec = recorded;
  const canRecordQ4 = isFourthQuarterWindow(game);
  const canLockS1 = canRecordQ4 || Boolean(s1Meta?.isTransitionWindow);

  const composedSnapshotDoc = snapshot
    ? composeSnapshotDocument(snapshot, gameRec, {
        linha_total_pregame: parseOptionalAnchor(
          pregameAnchors.linha_total_pregame
        ),
        spread_pregame: parseOptionalAnchor(pregameAnchors.spread_pregame),
      })
    : null;

  const integrityGate = composedSnapshotDoc
    ? validateSnapshotIntegrity(composedSnapshotDoc)
    : null;

  const hasLiveS1Lock = Boolean(gameRec.snapshot_1_inicio_q4);
  const hasAnyS1 = Boolean(composedSnapshotDoc?.snapshot_1_inicio_q4);
  const s1StatusLabel = hasLiveS1Lock
    ? 'S1 travado ao vivo'
    : hasAnyS1
      ? s1Meta?.source === 'official_q1_q3'
        ? 'S1 Auto: Oficial Q1–Q3'
        : s1Meta?.source === 'total_minus_q4'
          ? 'S1 Auto: Total−Q4'
          : s1Meta?.source === 'pbp_q1_q3'
            ? 'S1 Auto: Play-by-Play'
            : 'S1 Auto: Fim Q3'
      : s1Meta?.isEndOfQ3Reached && s1Meta?.source === 'unavailable'
        ? 'S1 indisponível (sem stats Q1–Q3)'
        : 'S1 aguardando fim do Q3';
  const s1OddsMirrored =
    !hasLiveS1Lock && hasAnyS1 && Boolean(s1Meta?.oddsMirroredFromQ4);

  const jsonToDisplay =
    jsonMode === 'snapshot'
      ? JSON.stringify(
          composedSnapshotDoc ?? {
            info: 'Snapshot indisponível para esta partida.',
          },
          null,
          2
        )
      : jsonMode === 'normalized'
        ? JSON.stringify(game, null, 2)
        : JSON.stringify(
            rawPayload ?? {
              info: 'Payload bruto indisponível para esta sessão.',
            },
            null,
            2
          );

  const captureSnapshot = async (
    slot: 'snapshot_1_inicio_q4' | 'snapshot_2_meio_q4'
  ) => {
    if (slot === 'snapshot_1_inicio_q4' ? !canLockS1 : !canRecordQ4) return;
    const fresh = (await onRefreshGame(game.game_id)) ?? snapshot;
    if (!fresh) return;
    const payloadToLock =
      slot === 'snapshot_1_inicio_q4'
        ? fresh.snapshot_1_inicio_q4 ?? fresh.snapshot_2_meio_q4
        : fresh.snapshot_2_meio_q4;
    onRecordSnapshot(game.game_id, slot, payloadToLock);
    setJsonMode('snapshot');
  };

  const handleCaptureSnapshot1 = () => captureSnapshot('snapshot_1_inicio_q4');
  const handleCaptureSnapshot2 = () => captureSnapshot('snapshot_2_meio_q4');

  const handleResetSnapshots = () => {
    onResetSnapshots(game.game_id);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonToDisplay);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([jsonToDisplay], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `game_${game.game_id}_${jsonMode}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const fmtVal = (v: number | null | undefined) =>
    v === null || v === undefined ? '—' : String(v);

  return (
    <div className="space-y-6">
      {/* Match Header & Scoreboard */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-medium">
              <span>{game.competition_name}</span>
              <span aria-hidden="true">·</span>
              <span>{game.country}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">ID {game.game_id}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Formato {game.period_format}
              </span>
              <span aria-hidden="true">·</span>
              <span>{game.status_label}</span>
              {game.clock ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-700">
                    {game.clock}
                  </span>
                </>
              ) : null}
            </div>
            <h2 className="mt-1.5 text-xl font-semibold text-slate-900 tracking-tight">
              {game.home_team.name} vs {game.away_team.name}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {onToggleFavorite ? (
              <FavoriteButton
                game={{
                  gameId: String(game.game_id),
                  league: game.competition_name,
                  country: game.country,
                  format: game.period_format,
                  homeTeam: game.home_team.name,
                  awayTeam: game.away_team.name,
                  status: game.status,
                  lastScore:
                    game.home_team.score !== null &&
                    game.away_team.score !== null
                      ? {
                          home: game.home_team.score,
                          away: game.away_team.score,
                        }
                      : null,
                  preGameTotal:
                    parseOptionalAnchor(pregameAnchors.linha_total_pregame) ??
                    snapshot?.linha_total_pregame ??
                    null,
                  preGameSpread:
                    parseOptionalAnchor(pregameAnchors.spread_pregame) ??
                    snapshot?.spread_pregame ??
                    null,
                  snapshots: {
                    q4Start: gameRec.snapshot_1_inicio_q4
                      ? {
                          capturedAt: new Date().toISOString(),
                          clock: game.clock ?? undefined,
                          payload:
                            gameRec.snapshot_1_inicio_q4 as unknown as Record<
                              string,
                              unknown
                            >,
                        }
                      : null,
                    q4Mid: gameRec.snapshot_2_meio_q4
                      ? {
                          capturedAt: new Date().toISOString(),
                          clock: game.clock ?? undefined,
                          payload:
                            gameRec.snapshot_2_meio_q4 as unknown as Record<
                              string,
                              unknown
                            >,
                        }
                      : null,
                  },
                }}
                active={isFavorite}
                onToggle={onToggleFavorite}
              />
            ) : null}
            <button
              type="button"
              onClick={() => onRefreshGame(game.game_id)}
              disabled={isLoading}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
              Atualizar Partida
            </button>
            {rawPayload ? (
              <button
                type="button"
                onClick={() => onSendToAiParser(rawPayload)}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-[#EA580C] rounded-md hover:bg-[#C2410C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Auditar no Parser IA
              </button>
            ) : null}
          </div>
        </div>

        {/* Snapshot Recorder Strip */}
        <div className="py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-900">
              Gravador de Snapshots Q4:
            </span>{' '}
            <span
              className={
                hasLiveS1Lock
                  ? 'font-medium text-[#15803D]'
                  : hasAnyS1
                    ? 'font-medium text-slate-800'
                    : 'text-slate-500'
              }
            >
              {s1StatusLabel}
            </span>
            {s1OddsMirrored ? (
              <span className="ml-1.5 text-[#B45309]">
                (odds espelhadas do Q4)
              </span>
            ) : null}{' '}
            ·{' '}
            {gameRec.snapshot_2_meio_q4 ? 'S2 travado' : 'S2 ao vivo'}
            {!canLockS1 ? (
              <span className="ml-2 text-[#B45309]">
                (trava manual disponível a partir da transição Q3→Q4)
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCaptureSnapshot1}
              disabled={!canLockS1}
              title={
                canLockS1
                  ? 'Trava o S1 (fim do Q3) com as odds atuais ao vivo'
                  : 'Disponível a partir da transição Q3→Q4'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-slate-100"
            >
              <Camera className="w-3.5 h-3.5" />
              Travar S1 (Fim Q3)
            </button>
            <button
              type="button"
              onClick={handleCaptureSnapshot2}
              disabled={!canRecordQ4}
              title={
                canRecordQ4
                  ? 'Grava o snapshot atual como meio do Q4'
                  : 'Disponível apenas durante o 4º quarto ao vivo'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-slate-100"
            >
              <Camera className="w-3.5 h-3.5" />
              Capturar Snapshot 2 (Meio Q4)
            </button>
            {gameRec.snapshot_1_inicio_q4 || gameRec.snapshot_2_meio_q4 ? (
              <button
                type="button"
                onClick={handleResetSnapshots}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Limpar
              </button>
            ) : null}
          </div>
        </div>

        {/* Quarter Scores Table */}
        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500 font-medium">
                <th className="py-2 text-left font-medium">Equipe</th>
                <th className="py-2 px-3 text-right font-mono">Q1</th>
                <th className="py-2 px-3 text-right font-mono">Q2</th>
                <th className="py-2 px-3 text-right font-mono">Q3</th>
                <th className="py-2 px-3 text-right font-mono">Q4</th>
                <th className="py-2 px-3 text-right font-mono">OT</th>
                <th className="py-2 pl-4 text-right font-mono text-slate-900">
                  Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="h-11">
                <td className="py-2 pr-4 font-medium text-slate-900">
                  {game.home_team.name}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    ({game.home_team.short_name} · Mandante)
                  </span>
                </td>
                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                  {fmtVal(game.home_team.quarter_scores.Q1)}
                </td>
                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                  {fmtVal(game.home_team.quarter_scores.Q2)}
                </td>
                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                  {fmtVal(game.home_team.quarter_scores.Q3)}
                </td>
                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                  {fmtVal(game.home_team.quarter_scores.Q4)}
                </td>
                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500">
                  {fmtVal(game.home_team.quarter_scores.OT)}
                </td>
                <td className="py-2 pl-4 text-right font-mono tabular-nums font-semibold text-base text-slate-900">
                  {fmtVal(game.home_team.score)}
                </td>
              </tr>
              <tr className="h-11">
                <td className="py-2 pr-4 font-medium text-slate-900">
                  {game.away_team.name}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    ({game.away_team.short_name} · Visitante)
                  </span>
                </td>
                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                  {fmtVal(game.away_team.quarter_scores.Q1)}
                </td>
                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                  {fmtVal(game.away_team.quarter_scores.Q2)}
                </td>
                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                  {fmtVal(game.away_team.quarter_scores.Q3)}
                </td>
                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                  {fmtVal(game.away_team.quarter_scores.Q4)}
                </td>
                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500">
                  {fmtVal(game.away_team.quarter_scores.OT)}
                </td>
                <td className="py-2 pl-4 text-right font-mono tabular-nums font-semibold text-base text-slate-900">
                  {fmtVal(game.away_team.score)}
                </td>
              </tr>
            </tbody>
            {(() => {
              const homeScore = game.home_team.score;
              const awayScore = game.away_team.score;
              const hasCombinedScore =
                typeof homeScore === 'number' &&
                Number.isFinite(homeScore) &&
                typeof awayScore === 'number' &&
                Number.isFinite(awayScore);
              const sumQuarter = (
                q: keyof typeof game.home_team.quarter_scores
              ) => {
                const h = game.home_team.quarter_scores[q];
                const a = game.away_team.quarter_scores[q];
                return typeof h === 'number' &&
                  Number.isFinite(h) &&
                  typeof a === 'number' &&
                  Number.isFinite(a)
                  ? String(h + a)
                  : '—';
              };

              return (
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50/70 h-11">
                    <td className="py-2 pr-4 text-xs font-semibold text-slate-700 whitespace-nowrap">
                      Total do Placar
                      {hasCombinedScore ? (
                        <span className="ml-2 font-mono font-normal text-slate-500">
                          ({homeScore} x {awayScore})
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-xs font-medium text-slate-600">
                      {sumQuarter('Q1')}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-xs font-medium text-slate-600">
                      {sumQuarter('Q2')}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-xs font-medium text-slate-600">
                      {sumQuarter('Q3')}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-xs font-medium text-slate-600">
                      {sumQuarter('Q4')}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-xs font-medium text-slate-500">
                      {sumQuarter('OT')}
                    </td>
                    <td className="py-2 pl-4 text-right font-mono tabular-nums font-semibold text-base text-[#EA580C] whitespace-nowrap">
                      {hasCombinedScore ? `${homeScore + awayScore} pts` : '—'}
                    </td>
                  </tr>
                </tfoot>
              );
            })()}
          </table>
        </div>
      </section>

      {/* Integrity Check & Market Odds Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Gate de Integridade Aritmética Pré-Motor
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Fórmula: ((FGM - 3PM) × 2) + (3PM × 3) + FTM = Placar
              </p>
            </div>
            {game.score_mismatch || integrityGate?.status === 'ENTRADA_BLOQUEADA' ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C]">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                ENTRADA BLOQUEADA · BOXSCORE_SCORE_MISMATCH
              </span>
            ) : integrityGate?.status === 'UNVERIFIABLE' ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309]">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Não verificável (boxscore parcial)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                Gate Aritmético: PASS
              </span>
            )}
          </div>

          <div className="mt-4 divide-y divide-slate-100 border-t border-slate-100 text-sm">
            {[
              {
                name: game.home_team.name,
                official:
                  integrityGate?.home.official ?? game.home_team.score,
                reconstructed:
                  integrityGate?.home.reconstructed ??
                  game.home_team.reconstructed_points,
                delta:
                  integrityGate?.home.delta ?? game.home_team.score_delta ?? null,
                mismatch:
                  integrityGate?.home.mismatch ?? game.home_team.score_mismatch,
              },
              {
                name: game.away_team.name,
                official:
                  integrityGate?.away.official ?? game.away_team.score,
                reconstructed:
                  integrityGate?.away.reconstructed ??
                  game.away_team.reconstructed_points,
                delta:
                  integrityGate?.away.delta ?? game.away_team.score_delta ?? null,
                mismatch:
                  integrityGate?.away.mismatch ?? game.away_team.score_mismatch,
              },
            ].map((row) => (
              <div
                key={row.name}
                className="py-3 flex items-center justify-between gap-4"
              >
                <span className="text-slate-700 font-medium truncate">
                  {row.name}
                </span>
                <div className="flex items-center gap-4 font-mono tabular-nums text-xs">
                  <span className="text-slate-500">
                    Oficial:{' '}
                    <strong className="text-slate-900">
                      {fmtVal(row.official)}
                    </strong>
                  </span>
                  <span className="text-slate-500">
                    Reconstruído:{' '}
                    <strong
                      className={
                        row.mismatch ? 'text-[#B91C1C]' : 'text-[#15803D]'
                      }
                    >
                      {fmtVal(row.reconstructed)}
                    </strong>
                  </span>
                  {row.delta !== null && row.delta !== 0 ? (
                    <span className="font-semibold text-[#B91C1C]">
                      Δ {row.delta > 0 ? `+${row.delta}` : row.delta}
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          {integrityGate?.s1 ? (
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600 font-medium">
                S1 (Fim Q3) ·{' '}
                {hasLiveS1Lock
                  ? 'Travado ao vivo'
                  : s1Meta?.source === 'official_q1_q3'
                    ? 'Oficial Q1–Q3'
                    : s1Meta?.source === 'total_minus_q4'
                      ? 'Total−Q4'
                      : s1Meta?.source === 'pbp_q1_q3'
                        ? 'Play-by-Play'
                        : 'Parcial'}
              </span>
              {integrityGate.s1.status === 'PASS' ? (
                <span className="inline-flex items-center gap-1 font-medium text-[#15803D] font-mono tabular-nums">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  PASS ({fmtVal(integrityGate.s1.home.official)}–
                  {fmtVal(integrityGate.s1.away.official)})
                </span>
              ) : integrityGate.s1.status === 'ENTRADA_BLOQUEADA' ? (
                <span className="inline-flex items-center gap-1 font-semibold text-[#B91C1C] font-mono tabular-nums">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  DIVERGÊNCIA (Δ {integrityGate.s1.home.delta ?? 0}/
                  {integrityGate.s1.away.delta ?? 0})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-medium text-[#B45309]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Não verificável
                </span>
              )}
            </div>
          ) : null}

          {composedSnapshotDoc ? (
            <div className="mt-3 pt-3 border-t border-slate-100 text-xs">
              {composedSnapshotDoc.season_context ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
                  <span className="font-medium text-[#15803D]">
                    season_context ativo ({composedSnapshotDoc.season_context.tipo})
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500">
                    {game.home_team.short_name}{' '}
                    {composedSnapshotDoc.season_context.team_a.ppg ?? '—'}/
                    {composedSnapshotDoc.season_context.team_a
                      .points_allowed_per_game ?? '—'}
                    {composedSnapshotDoc.season_context.team_a.w != null &&
                    composedSnapshotDoc.season_context.team_a.l != null
                      ? ` (${composedSnapshotDoc.season_context.team_a.w}-${composedSnapshotDoc.season_context.team_a.l})`
                      : ''}{' '}
                    · {game.away_team.short_name}{' '}
                    {composedSnapshotDoc.season_context.team_b.ppg ?? '—'}/
                    {composedSnapshotDoc.season_context.team_b
                      .points_allowed_per_game ?? '—'}
                    {composedSnapshotDoc.season_context.team_b.w != null &&
                    composedSnapshotDoc.season_context.team_b.l != null
                      ? ` (${composedSnapshotDoc.season_context.team_b.w}-${composedSnapshotDoc.season_context.team_b.l})`
                      : ''}
                  </span>
                </div>
              ) : (
                <div className="text-[#B45309] font-medium">
                  SEASON_CONTEXT_MISSING_FALLBACK (80 PPG fallback)
                </div>
              )}
            </div>
          ) : null}
        </section>

        {/* Market Odds */}
        <section className="bg-white border border-slate-200 rounded-lg p-6">
          {(() => {
            const mainLine =
              game.market_odds.linha_principal ?? game.market_odds.total_line;
            const mainOver =
              game.market_odds.odd_over ?? game.market_odds.over_odds;
            const mainUnder =
              game.market_odds.odd_under ?? game.market_odds.under_odds;
            const bookmaker = game.market_odds.bookmaker;
            const lastUpdate = game.market_odds.last_update;
            const formattedUpdate = lastUpdate
              ? new Date(lastUpdate).toLocaleTimeString('pt-BR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : null;

            return (
              <>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Mercado de Odds &amp; Totais
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      {bookmaker
                        ? `Casa: ${bookmaker}${
                            formattedUpdate
                              ? ` · Atualizado às ${formattedUpdate}`
                              : ''
                          }`
                        : 'Linhas numéricas tipadas em float extraídas do mercado Totals'}
                    </p>
                    {(snapshot?.quantitative_context?.market
                      .handicap_favorito_pregame ||
                      snapshot?.snapshot_2_meio_q4.mercado_odds
                        .handicap_favorito) && (
                      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 font-mono tabular-nums">
                        {snapshot?.quantitative_context?.market
                          .handicap_favorito_pregame && (
                          <span>
                            <span className="font-sans text-slate-500">
                              Pré-jogo:{' '}
                            </span>
                            {
                              snapshot.quantitative_context.market
                                .handicap_favorito_pregame
                            }
                            {snapshot.linha_total_pregame !== null
                              ? ` · O/U ${snapshot.linha_total_pregame}`
                              : ''}
                          </span>
                        )}
                        {snapshot?.snapshot_2_meio_q4.mercado_odds
                          .handicap_favorito && (
                          <span>
                            <span className="font-sans text-slate-500">
                              Live:{' '}
                            </span>
                            {
                              snapshot.snapshot_2_meio_q4.mercado_odds
                                .handicap_favorito
                            }
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                    {mainLine !== null
                      ? `Total ${mainLine}`
                      : 'Sem linha principal'}
                  </span>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3">
                  {mainLine === null && game.market_odds.alt_lines.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3">
                      Nenhuma linha Over/Under disponível para esta partida no momento.
                    </p>
                  ) : (
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-slate-500 border-b border-slate-100">
                          <th className="py-1.5 text-left font-medium">Tipo</th>
                          <th className="py-1.5 text-right font-mono">Linha</th>
                          <th className="py-1.5 text-right font-mono">Over</th>
                          <th className="py-1.5 text-right font-mono">Under</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        {mainLine !== null ? (
                          <tr className="h-9">
                            <td className="font-sans font-medium text-slate-900">
                              {bookmaker ? `Principal (${bookmaker})` : 'Principal'}
                            </td>
                            <td className="text-right font-semibold text-slate-900">
                              {mainLine}
                            </td>
                            <td className="text-right text-slate-700">
                              {mainOver ?? '—'}
                            </td>
                            <td className="text-right text-slate-700">
                              {mainUnder ?? '—'}
                            </td>
                          </tr>
                        ) : null}
                        {game.market_odds.alt_lines.map((alt) => (
                          <tr key={alt.line} className="h-9">
                            <td className="font-sans text-slate-600">
                              Alternativa
                            </td>
                            <td className="text-right text-slate-800">
                              {alt.line}
                            </td>
                            <td className="text-right text-slate-600">
                              {alt.over_odds ?? '—'}
                            </td>
                            <td className="text-right text-slate-600">
                              {alt.under_odds ?? '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                {/* Optional Pre-Game Anchors */}
                <div className="mt-4 pt-4 border-t border-slate-100">
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span className="text-xs font-semibold text-slate-800">
                      Âncoras Pré-Jogo (Opcional)
                    </span>
                    {pregameAnchors.linha_total_pregame ||
                    pregameAnchors.spread_pregame ? (
                      <button
                        type="button"
                        onClick={() =>
                          onChangePregameAnchors(game.game_id, {
                            linha_total_pregame: '',
                            spread_pregame: '',
                          })
                        }
                        className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        Limpar âncoras
                      </button>
                    ) : snapshot?.linha_total_pregame !== null ||
                      snapshot?.spread_pregame !== null ? (
                      <span className="text-[11px] font-medium text-[#15803D]">
                        Pré-jogo coletado automaticamente
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        Tipadas como null na raiz quando vazias
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor={`pregame-total-${game.game_id}`}
                        className="block text-xs text-slate-600 mb-1"
                      >
                        Linha Total Pré-Jogo
                      </label>
                      <input
                        id={`pregame-total-${game.game_id}`}
                        type="number"
                        step="0.5"
                        value={pregameAnchors.linha_total_pregame}
                        onChange={(e) =>
                          onChangePregameAnchors(game.game_id, {
                            ...pregameAnchors,
                            linha_total_pregame: e.target.value,
                          })
                        }
                        placeholder={
                          snapshot?.linha_total_pregame !== null &&
                          snapshot?.linha_total_pregame !== undefined
                            ? `Auto: ${snapshot.linha_total_pregame}`
                            : 'Ex: 224.5'
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`pregame-spread-${game.game_id}`}
                        className="block text-xs text-slate-600 mb-1"
                      >
                        Spread Pré-Jogo
                        {snapshot?.quantitative_context?.market
                          .handicap_favorito_pregame
                          ? ` (${snapshot.quantitative_context.market.handicap_favorito_pregame})`
                          : ''}
                      </label>
                      <input
                        id={`pregame-spread-${game.game_id}`}
                        type="number"
                        step="0.5"
                        value={pregameAnchors.spread_pregame}
                        onChange={(e) =>
                          onChangePregameAnchors(game.game_id, {
                            ...pregameAnchors,
                            spread_pregame: e.target.value,
                          })
                        }
                        placeholder={
                          snapshot?.spread_pregame !== null &&
                          snapshot?.spread_pregame !== undefined
                            ? `Auto: ${snapshot.spread_pregame}`
                            : 'Ex: -6.5'
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                      />
                    </div>
                  </div>
                </div>
              </>
            );
          })()}
        </section>
      </div>

      {/* Boxscore Volume Table + JSON Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6">
          <div className="pb-4 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">
              Boxscore Volume Padronizado
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Contagens absolutas extraídas de /web/game/ e /web/game/stats/.
            </p>
          </div>

          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 text-left font-medium">Métrica</th>
                  <th className="py-2.5 text-left font-medium">Descrição</th>
                  <th className="py-2.5 px-3 text-right font-mono font-medium">
                    {game.home_team.short_name}
                  </th>
                  <th className="py-2.5 pl-3 text-right font-mono font-medium">
                    {game.away_team.short_name}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {VOLUME_STAT_ROWS.map((row) => (
                  <tr
                    key={row.key}
                    className="h-9 hover:bg-slate-50 transition-colors"
                  >
                    <td className="py-1.5 font-mono text-xs font-semibold text-slate-900">
                      {row.label}
                    </td>
                    <td className="py-1.5 text-xs text-slate-600">
                      {row.description}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums text-xs text-slate-900">
                      {fmtVal(game.home_team.boxscore_volume[row.key])}
                    </td>
                    <td className="py-1.5 pl-3 text-right font-mono tabular-nums text-xs text-slate-900">
                      {fmtVal(game.away_team.boxscore_volume[row.key])}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* JSON Inspector */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setJsonMode('snapshot')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  jsonMode === 'snapshot'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                JSON Snapshot (Modelo)
              </button>
              <button
                type="button"
                onClick={() => setJsonMode('normalized')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  jsonMode === 'normalized'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                JSON Normalizado (NBA)
              </button>
              <button
                type="button"
                onClick={() => setJsonMode('raw')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  jsonMode === 'raw'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                JSON Bruto (365Scores)
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Baixar
              </button>
            </div>
          </div>

          <pre className="mt-4 flex-1 max-h-[680px] overflow-auto bg-[#0F172A] text-slate-100 p-4 rounded-md font-mono text-xs leading-relaxed">
            {jsonToDisplay}
          </pre>
        </section>
      </div>
    </div>
  );
}
