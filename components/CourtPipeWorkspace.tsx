'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  Menu,
  Play,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  DiscoveredCompetition,
  DiscoveredGameSummary,
  NormalizedBasketballGame,
} from '@/lib/365scores/types';
import {
  composeSnapshotDocument,
  type RecordedSnapshots,
  type SnapshotDocument,
} from '@/lib/365scores/snapshot';
import { getApiAuthHeaders } from '@/lib/api-client-auth';
import BoxscoreInspector, {
  parseOptionalAnchor,
  type PregameAnchorInputs,
} from './BoxscoreInspector';
import SchemaReferenceView from './SchemaReferenceView';
import UniversalParserView from './UniversalParserView';

type ActiveTab = 'collector' | 'inspector' | 'parser' | 'schema';
type SourceMode = 'current' | 'date_range';
type StatusFilter = 'all' | 'live' | 'finished' | 'scheduled';

// Mesmo fuso usado pela API/snapshot, para não divergir fora do Brasil.
const DISPLAY_TIME_ZONE = 'America/Fortaleza';

function formatTodayBR(): string {
  try {
    const parts = new Intl.DateTimeFormat('pt-BR', {
      timeZone: DISPLAY_TIME_ZONE,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).formatToParts(new Date());
    const get = (type: string) =>
      parts.find((p) => p.type === type)?.value ?? '';
    return `${get('day')}/${get('month')}/${get('year')}`;
  } catch {
    const now = new Date();
    return `${String(now.getDate()).padStart(2, '0')}/${String(
      now.getMonth() + 1
    ).padStart(2, '0')}/${now.getFullYear()}`;
  }
}

function formatTimeBR(iso: string): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: DISPLAY_TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }
}

export default function CourtPipeWorkspace() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('collector');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Discovery state
  const [sourceMode, setSourceMode] = useState<SourceMode>('current');
  const [startDate, setStartDate] = useState<string>(() => formatTodayBR());
  const [endDate, setEndDate] = useState<string>(() => formatTodayBR());
  const [competitions, setCompetitions] = useState<DiscoveredCompetition[]>([]);
  const [games, setGames] = useState<DiscoveredGameSummary[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [isDiscovering, setIsDiscovering] = useState<boolean>(true);
  const [discoverError, setDiscoverError] = useState<string | null>(null);

  // Filters (Stats-only enabled by default per user preference)
  const [selectedCompetitionId, setSelectedCompetitionId] = useState<
    number | null
  >(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [onlyWithStats, setOnlyWithStats] = useState<boolean>(true);
  const [onlyWithOdds, setOnlyWithOdds] = useState<boolean>(false);
  const [onlyWithPbp, setOnlyWithPbp] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Selection & Batch collection state
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [collectedMap, setCollectedMap] = useState<
    Record<number, NormalizedBasketballGame>
  >({});
  const [snapshotMap, setSnapshotMap] = useState<
    Record<number, SnapshotDocument>
  >({});
  // Capturas manuais de Q4 ficam no workspace para sobreviver à troca de abas
  // e entram na exportação em lote.
  const [recordedSnapshotsMap, setRecordedSnapshotsMap] = useState<
    Record<number, RecordedSnapshots>
  >({});
  const [pregameAnchorsMap, setPregameAnchorsMap] = useState<
    Record<number, PregameAnchorInputs>
  >({});
  const [rawMap, setRawMap] = useState<Record<number, unknown>>({});
  const [lastCollectedGameId, setLastCollectedGameId] = useState<number | null>(
    null
  );
  const [isCollecting, setIsCollecting] = useState<boolean>(false);
  const [collectProgress, setCollectProgress] = useState<{
    index: number;
    total: number;
    currentGameId: number | null;
    errors: number;
  } | null>(null);
  const [collectError, setCollectError] = useState<string | null>(null);
  const [collectSummary, setCollectSummary] = useState<{
    collectedCount: number;
    errorCount: number;
  } | null>(null);
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);
  const [copiedBatch, setCopiedBatch] = useState<boolean>(false);
  const [copiedRowGameId, setCopiedRowGameId] = useState<number | null>(null);

  // Inspector & Parser handoff
  const [inspectedGameId, setInspectedGameId] = useState<number | null>(null);
  const [isInspectingSingle, setIsInspectingSingle] = useState<boolean>(false);
  const [parserSeedJson, setParserSeedJson] = useState<string | undefined>(
    undefined
  );

  const discoverGames = useCallback(
    async (modeOverride?: SourceMode) => {
      const mode = modeOverride ?? sourceMode;
      setIsDiscovering(true);
      setDiscoverError(null);

      try {
        const params = new URLSearchParams();
        params.set('mode', mode);
        if (mode === 'date_range') {
          params.set('startDate', startDate);
          params.set('endDate', endDate);
        }

        const res = await fetch(`/api/games/discover?${params.toString()}`, {
          cache: 'no-store',
          headers: getApiAuthHeaders(),
        });
        const data = (await res.json()) as {
          competitions?: DiscoveredCompetition[];
          games?: DiscoveredGameSummary[];
          fetchedAt?: string;
          error?: string;
        };

        if (!res.ok) {
          throw new Error(data.error || `Erro HTTP ${res.status}`);
        }

        setCompetitions(data.competitions ?? []);
        setGames(data.games ?? []);
        setFetchedAt(data.fetchedAt ?? new Date().toISOString());
      } catch (err) {
        setDiscoverError(
          err instanceof Error
            ? err.message
            : 'Erro ao consultar partidas no 365Scores.'
        );
      } finally {
        setIsDiscovering(false);
      }
    },
    [sourceMode, startDate, endDate]
  );

  useEffect(() => {
    let active = true;
    fetch('/api/games/discover?mode=current', {
      cache: 'no-store',
      headers: getApiAuthHeaders(),
    })
      .then(async (res) => {
        const data = (await res.json()) as {
          competitions?: DiscoveredCompetition[];
          games?: DiscoveredGameSummary[];
          fetchedAt?: string;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || `Erro HTTP ${res.status}`);
        }
        if (!active) return;
        setCompetitions(data.competitions ?? []);
        setGames(data.games ?? []);
        setFetchedAt(data.fetchedAt ?? new Date().toISOString());
      })
      .catch((err) => {
        if (!active) return;
        setDiscoverError(
          err instanceof Error
            ? err.message
            : 'Erro ao consultar partidas no 365Scores.'
        );
      })
      .finally(() => {
        if (active) setIsDiscovering(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const statsAvailableCount = useMemo(
    () => games.filter((g) => g.has_stats || g.has_lineups).length,
    [games]
  );

  const availabilityScopedGames = useMemo(() => {
    return games.filter((g) => {
      if (onlyWithStats && !(g.has_stats || g.has_lineups)) {
        return false;
      }
      if (onlyWithOdds && !(g.has_bets || g.has_odds)) {
        return false;
      }
      if (onlyWithPbp && !g.has_play_by_play) {
        return false;
      }
      return true;
    });
  }, [games, onlyWithStats, onlyWithOdds, onlyWithPbp]);

  const visibleCompetitions = useMemo(() => {
    const counts = new Map<number, DiscoveredCompetition>();
    for (const g of availabilityScopedGames) {
      if (g.competition_id === null) continue;
      const existing = counts.get(g.competition_id);
      if (existing) {
        existing.game_count += 1;
      } else {
        const meta = competitions.find((c) => c.id === g.competition_id);
        counts.set(g.competition_id, {
          id: g.competition_id,
          name: meta?.name ?? g.competition_name,
          country: meta?.country ?? g.country,
          game_count: 1,
        });
      }
    }
    return Array.from(counts.values()).sort(
      (a, b) => b.game_count - a.game_count
    );
  }, [availabilityScopedGames, competitions]);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return availabilityScopedGames.filter((g) => {
      if (
        selectedCompetitionId !== null &&
        g.competition_id !== selectedCompetitionId
      ) {
        return false;
      }
      if (statusFilter !== 'all' && g.status !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = `${g.competition_name} ${g.country} ${g.home_name} ${g.away_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [availabilityScopedGames, selectedCompetitionId, statusFilter, searchQuery]);

  const collectedList = useMemo(
    () => Object.values(collectedMap),
    [collectedMap]
  );

  const mismatchCount = useMemo(
    () => collectedList.filter((g) => g.score_mismatch).length,
    [collectedList]
  );

  const unverifiableCount = useMemo(
    () =>
      collectedList.filter((g) => g.integrity_status === 'unverifiable').length,
    [collectedList]
  );

  const toggleSelectGame = (gameId: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(gameId)) next.delete(gameId);
      else next.add(gameId);
      return next;
    });
  };

  const selectAllVisible = () => {
    const capped = filteredGames.slice(0, 40).map((g) => g.game_id);
    setSelectedIds(new Set(capped));
    setSelectionNotice(
      filteredGames.length > 40
        ? `Seleção limitada a 40 partidas (de ${filteredGames.length} visíveis).`
        : null
    );
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    setSelectionNotice(null);
  };

  const handleBatchCollect = async () => {
    const targetIds =
      selectedIds.size > 0
        ? Array.from(selectedIds)
        : filteredGames.slice(0, 15).map((g) => g.game_id);

    if (targetIds.length === 0) return;

    setIsCollecting(true);
    setCollectError(null);
    setCollectSummary(null);
    setSelectionNotice(null);
    setCollectProgress({
      index: 0,
      total: targetIds.length,
      currentGameId: targetIds[0],
      errors: 0,
    });

    try {
      const gamesById = new Map(games.map((g) => [g.game_id, g]));
      const gamesMeta = targetIds.map((id) => {
        const g = gamesById.get(id);
        return {
          gameId: id,
          competitionName: g?.competition_name,
          country: g?.country,
          homeName: g?.home_name,
          awayName: g?.away_name,
          startTime: g?.start_time ?? null,
        };
      });

      const res = await fetch('/api/games/collect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getApiAuthHeaders(),
        },
        body: JSON.stringify({ gameIds: targetIds, gamesMeta, delayMs: 500 }),
      });

      if (!res.ok || !res.body) {
        const errPayload = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(errPayload.error || `Erro HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() ?? '';

        for (const chunk of chunks) {
          const lines = chunk.split('\n');
          let eventName = 'message';
          let dataStr = '';

          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataStr += line.slice(5).trim();
            }
          }

          if (!dataStr) continue;
          let payload: {
            index?: number;
            total?: number;
            gameId?: number;
            status?: string;
            game?: NormalizedBasketballGame;
            snapshot?: SnapshotDocument;
            raw?: unknown;
            error?: string;
            errorCount?: number;
            collectedCount?: number;
          };
          try {
            payload = JSON.parse(dataStr);
          } catch {
            continue;
          }

          if (eventName === 'progress') {
            setCollectProgress((prev) => ({
              index: payload.index ?? prev?.index ?? 0,
              total: payload.total ?? prev?.total ?? targetIds.length,
              currentGameId: payload.gameId ?? null,
              errors:
                (prev?.errors ?? 0) + (payload.status === 'error' ? 1 : 0),
            }));

            if (payload.status === 'done' && payload.game) {
              const normalizedGame = payload.game;
              setCollectedMap((prev) => ({
                ...prev,
                [normalizedGame.game_id]: normalizedGame,
              }));
              if (payload.snapshot) {
                setSnapshotMap((prev) => ({
                  ...prev,
                  [normalizedGame.game_id]: payload.snapshot!,
                }));
                setLastCollectedGameId(normalizedGame.game_id);
              }
              if (payload.raw) {
                setRawMap((prev) => ({
                  ...prev,
                  [normalizedGame.game_id]: payload.raw,
                }));
              }
            }
          } else if (eventName === 'error') {
            setCollectError(payload.error ?? 'Erro durante a coleta em lote.');
          } else if (eventName === 'complete') {
            const collectedCount = payload.collectedCount ?? 0;
            setCollectSummary({
              collectedCount,
              errorCount: payload.errorCount ?? 0,
            });
            setCollectProgress({
              index: payload.total ?? targetIds.length,
              total: payload.total ?? targetIds.length,
              currentGameId: null,
              errors: payload.errorCount ?? 0,
            });
          }
        }
      }
    } catch (err) {
      setCollectError(
        err instanceof Error
          ? err.message
          : 'Erro durante a coleta sequencial em lote.'
      );
    } finally {
      setIsCollecting(false);
    }
  };

  const handleInspectGame = async (
    gameId: number,
    forceRefresh = false
  ): Promise<SnapshotDocument | null> => {
    setInspectedGameId(gameId);
    setActiveTab('inspector');

    if (!forceRefresh && collectedMap[gameId] && snapshotMap[gameId]) {
      return snapshotMap[gameId];
    }

    setIsInspectingSingle(true);
    try {
      const res = await fetch(`/api/games/${gameId}`, {
        cache: 'no-store',
        headers: getApiAuthHeaders(),
      });
      const data = (await res.json()) as {
        normalized?: NormalizedBasketballGame;
        snapshot?: SnapshotDocument;
        raw?: unknown;
        error?: string;
      };
      if (!res.ok || !data.normalized) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setCollectedMap((prev) => ({
        ...prev,
        [gameId]: data.normalized!,
      }));
      if (data.snapshot) {
        setSnapshotMap((prev) => ({
          ...prev,
          [gameId]: data.snapshot!,
        }));
        setLastCollectedGameId(gameId);
      }
      if (data.raw) {
        setRawMap((prev) => ({
          ...prev,
          [gameId]: data.raw,
        }));
      }
      return data.snapshot ?? null;
    } catch (err) {
      setCollectError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar os detalhes da partida.'
      );
      return null;
    } finally {
      setIsInspectingSingle(false);
    }
  };

  const handleRecordSnapshot = (
    gameId: number,
    slot: 'snapshot_1_inicio_q4' | 'snapshot_2_meio_q4',
    payload: RecordedSnapshots['snapshot_1_inicio_q4']
  ) => {
    if (!payload) return;
    setRecordedSnapshotsMap((prev) => ({
      ...prev,
      [gameId]: {
        ...prev[gameId],
        [slot]: payload,
      },
    }));
  };

  const handleResetSnapshots = (gameId: number) => {
    setRecordedSnapshotsMap((prev) => {
      const next = { ...prev };
      delete next[gameId];
      return next;
    });
  };

  const handleChangePregameAnchors = (
    gameId: number,
    next: PregameAnchorInputs
  ) => {
    setPregameAnchorsMap((prev) => ({
      ...prev,
      [gameId]: next,
    }));
  };

  const buildComposedSnapshotById = useCallback(
    (gameId: number): SnapshotDocument | null => {
      const snap = snapshotMap[gameId];
      if (!snap) return null;
      const rec = recordedSnapshotsMap[gameId];
      const anchors = pregameAnchorsMap[gameId];
      return composeSnapshotDocument(snap, rec, {
        linha_total_pregame: parseOptionalAnchor(
          anchors?.linha_total_pregame ?? ''
        ),
        spread_pregame: parseOptionalAnchor(anchors?.spread_pregame ?? ''),
      });
    },
    [snapshotMap, recordedSnapshotsMap, pregameAnchorsMap]
  );

  const collectedSnapshotIds = useMemo(
    () =>
      Object.keys(snapshotMap)
        .map((k) => Number(k))
        .filter((id) => Number.isFinite(id)),
    [snapshotMap]
  );

  const singleCopyTargetId = useMemo(() => {
    if (inspectedGameId && snapshotMap[inspectedGameId]) {
      return inspectedGameId;
    }
    if (lastCollectedGameId && snapshotMap[lastCollectedGameId]) {
      return lastCollectedGameId;
    }
    if (collectedSnapshotIds.length > 0) {
      return collectedSnapshotIds[collectedSnapshotIds.length - 1];
    }
    return null;
  }, [inspectedGameId, lastCollectedGameId, snapshotMap, collectedSnapshotIds]);

  const handleCopySingleSnapshot = async (gameId: number) => {
    const doc = buildComposedSnapshotById(gameId);
    if (!doc) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(doc, null, 2));
      setCopiedRowGameId(gameId);
      setTimeout(() => {
        setCopiedRowGameId((curr) => (curr === gameId ? null : curr));
      }, 1800);
    } catch {
      // Ignore
    }
  };

  const handleCopyToolbarSingleJson = async () => {
    if (singleCopyTargetId === null) return;
    const doc = buildComposedSnapshotById(singleCopyTargetId);
    if (!doc) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(doc, null, 2));
      setCopiedBatch(true);
      setTimeout(() => setCopiedBatch(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleExportBatchJson = () => {
    if (collectedSnapshotIds.length === 0) return;

    let exportObj: unknown;
    let fileName: string;

    if (collectedSnapshotIds.length === 1) {
      const onlyId = collectedSnapshotIds[0];
      const doc = buildComposedSnapshotById(onlyId);
      if (!doc) return;
      exportObj = doc;
      fileName = `predbask_snapshot_${onlyId}.json`;
    } else {
      const partidas: Record<string, SnapshotDocument> = {};
      for (const id of collectedSnapshotIds) {
        const doc = buildComposedSnapshotById(id);
        if (doc) {
          partidas[String(id)] = doc;
        }
      }
      exportObj = {
        total_partidas: Object.keys(partidas).length,
        partidas,
      };
      fileName = `predbask_backup_lote_${new Date()
        .toISOString()
        .slice(0, 10)}.json`;
    }

    const blob = new Blob([JSON.stringify(exportObj, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderStatusText = (g: DiscoveredGameSummary) => {
    if (g.status === 'live') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309]">
          <Radio className="w-3.5 h-3.5 shrink-0" />
          <span>{g.clock ? `${g.status_label} · ${g.clock}` : g.status_label}</span>
        </span>
      );
    }
    if (g.status === 'finished') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
          <span>{g.status_label}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>
          {g.start_time ? formatTimeBR(g.start_time) : g.status_label}
        </span>
      </span>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              aria-label="Alternar filtros laterais"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
            >
              {mobileFiltersOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
            <Link
              href="/"
              className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            >
              Pred/Bask
            </Link>
          </div>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('collector')}
              className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'collector'
                  ? 'border-[#EA580C] text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Coletor Multi-Ligas
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('inspector')}
              className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'inspector'
                  ? 'border-[#EA580C] text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Boxscore &amp; Integridade
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('parser')}
              className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'parser'
                  ? 'border-[#EA580C] text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Parser Universal IA
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('schema')}
              className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'schema'
                  ? 'border-[#EA580C] text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Schema &amp; Prompts
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => discoverGames()}
              disabled={isDiscovering}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#EA580C] rounded-md hover:bg-[#C2410C] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isDiscovering ? 'animate-spin' : ''}`}
              />
              Atualizar Jogos
            </button>
          </div>
        </div>

        {/* Mobile Secondary Tab Strip */}
        <div className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
          <button
            type="button"
            onClick={() => setActiveTab('collector')}
            className={`whitespace-nowrap shrink-0 py-1 ${
              activeTab === 'collector'
                ? 'text-[#EA580C] font-semibold'
                : 'text-slate-600'
            }`}
          >
            Coletor
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('inspector')}
            className={`whitespace-nowrap shrink-0 py-1 ${
              activeTab === 'inspector'
                ? 'text-[#EA580C] font-semibold'
                : 'text-slate-600'
            }`}
          >
            Boxscore
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('parser')}
            className={`whitespace-nowrap shrink-0 py-1 ${
              activeTab === 'parser'
                ? 'text-[#EA580C] font-semibold'
                : 'text-slate-600'
            }`}
          >
            Parser IA
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('schema')}
            className={`whitespace-nowrap shrink-0 py-1 ${
              activeTab === 'schema'
                ? 'text-[#EA580C] font-semibold'
                : 'text-slate-600'
            }`}
          >
            Schema
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 flex flex-col lg:flex-row gap-6">
        {/* Sidebar Filters (shown in collector mode, or drawer on mobile) */}
        {activeTab === 'collector' ? (
          <aside
            className={`${
              mobileFiltersOpen ? 'block' : 'hidden'
            } lg:block w-full lg:w-64 shrink-0 space-y-6`}
          >
            {/* Source Mode */}
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                Fonte 365Scores (sports=2)
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
                <button
                  type="button"
                  onClick={() => {
                    setSourceMode('current');
                    discoverGames('current');
                  }}
                  className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sourceMode === 'current'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Hoje
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('date_range')}
                  className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sourceMode === 'date_range'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Período
                </button>
              </div>

              {sourceMode === 'date_range' ? (
                <div className="space-y-2.5 pt-1">
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">
                      Data inicial (DD/MM/AAAA)
                    </label>
                    <input
                      type="text"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      placeholder="DD/MM/AAAA"
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">
                      Data final (DD/MM/AAAA)
                    </label>
                    <input
                      type="text"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      placeholder="DD/MM/AAAA"
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => discoverGames('date_range')}
                    disabled={isDiscovering}
                    className="w-full py-2 px-3 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Buscar Período
                  </button>
                </div>
              ) : null}
            </div>

            {/* Competitions List */}
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h2 className="text-xs font-semibold text-slate-900">
                  Competições ({visibleCompetitions.length})
                </h2>
                {selectedCompetitionId !== null ? (
                  <button
                    type="button"
                    onClick={() => setSelectedCompetitionId(null)}
                    className="text-xs text-[#EA580C] hover:underline cursor-pointer"
                  >
                    Todas
                  </button>
                ) : null}
              </div>

              <div className="mt-2 max-h-[380px] overflow-y-auto divide-y divide-slate-50">
                <button
                  type="button"
                  onClick={() => setSelectedCompetitionId(null)}
                  className={`w-full py-2 px-2 flex items-center justify-between text-xs rounded transition-colors cursor-pointer ${
                    selectedCompetitionId === null
                      ? 'bg-slate-100 font-semibold text-slate-900'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">Todas as ligas</span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {availabilityScopedGames.length}
                  </span>
                </button>

                {visibleCompetitions.map((comp) => (
                  <button
                    key={comp.id}
                    type="button"
                    onClick={() =>
                      setSelectedCompetitionId(
                        selectedCompetitionId === comp.id ? null : comp.id
                      )
                    }
                    className={`w-full py-2 px-2 flex items-center justify-between gap-2 text-left text-xs rounded transition-colors cursor-pointer ${
                      selectedCompetitionId === comp.id
                        ? 'bg-[#EA580C]/10 font-semibold text-[#9A3412]'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate">{comp.name}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {comp.country}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-slate-500 shrink-0">
                      {comp.game_count}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </aside>
        ) : null}

        {/* Main Workspace Viewport */}
        <main className="flex-1 min-w-0">
          {activeTab === 'collector' ? (
            <div className="space-y-6">
              {/* 4-Column Summary Strip */}
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-500">
                    Com estatísticas disponíveis
                  </div>
                  <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                    {statsAvailableCount}
                    <span className="text-sm font-normal text-slate-400">
                      {' '}
                      / {games.length}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {fetchedAt
                      ? `Atualizado às ${formatTimeBR(fetchedAt)}`
                      : 'Aguardando consulta'}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-500">Ligas no recorte</div>
                  <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                    {visibleCompetitions.length}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    Total descoberto: {competitions.length} ligas
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-500">
                    Normalizadas (padrão NBA)
                  </div>
                  <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                    {collectedList.length}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    Volume puro sem percentuais
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-500">
                    Alertas de integridade
                  </div>
                  <div
                    className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums ${
                      mismatchCount > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                    }`}
                  >
                    {mismatchCount}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {mismatchCount > 0
                      ? 'score_mismatch detectado'
                      : unverifiableCount > 0
                        ? `${unverifiableCount} não verificável(is)`
                        : 'Nenhuma divergência detectada'}
                  </div>
                </div>
              </div>

              {/* Error Banner */}
              {discoverError || collectError ? (
                <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start justify-between gap-4 text-xs text-[#B91C1C]">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{discoverError || collectError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscoverError(null);
                      setCollectError(null);
                    }}
                    className="text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : null}

              {/* Batch completion summary (persists after the stream ends) */}
              {collectSummary ? (
                <div
                  className={`rounded-lg p-4 flex items-start justify-between gap-4 text-xs ${
                    collectSummary.errorCount > 0
                      ? 'bg-amber-50 border border-amber-200 text-[#B45309]'
                      : 'bg-emerald-50 border border-emerald-200 text-[#15803D]'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {collectSummary.errorCount > 0 ? (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>
                      Coleta concluída: {collectSummary.collectedCount} partida(s)
                      {collectSummary.errorCount > 0
                        ? `, ${collectSummary.errorCount} erro(s).`
                        : ' sem erros.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCollectSummary(null)}
                    className="text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : null}

              {/* Controls & Batch Collector Toolbar */}
              <section className="bg-white border border-slate-200 rounded-lg">
                <div className="p-4 border-b border-slate-100 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Buscar equipe ou liga..."
                          className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md w-52 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                        />
                      </div>

                      {/* Scope Toggle: Com Estatísticas (default) vs Todos */}
                      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                        <button
                          type="button"
                          onClick={() => setOnlyWithStats(true)}
                          className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            onlyWithStats
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Com Estatísticas
                        </button>
                        <button
                          type="button"
                          onClick={() => setOnlyWithStats(false)}
                          className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            !onlyWithStats
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Todos ({games.length})
                        </button>
                      </div>

                      {/* Combinable Odds & Play-by-Play Filters */}
                      <button
                        type="button"
                        onClick={() => setOnlyWithOdds((v) => !v)}
                        title="A lista usa apenas hasBets/hasOdds como sinal. Totais reais aparecem após coletar."
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          onlyWithOdds
                            ? 'bg-[#EA580C]/10 border-[#EA580C] text-[#9A3412]'
                            : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Com Odds
                      </button>

                      <button
                        type="button"
                        onClick={() => setOnlyWithPbp((v) => !v)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          onlyWithPbp
                            ? 'bg-[#EA580C]/10 border-[#EA580C] text-[#9A3412]'
                            : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Com Play-by-Play
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={
                          selectedIds.size > 0 ? clearSelection : selectAllVisible
                        }
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {selectedIds.size > 0
                          ? `Limpar (${selectedIds.size})`
                          : 'Selecionar Visíveis'}
                      </button>

                      <button
                        type="button"
                        onClick={handleBatchCollect}
                        disabled={isCollecting || filteredGames.length === 0}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        {isCollecting
                          ? 'Coletando Lote...'
                          : selectedIds.size > 0
                            ? `Coletar ${selectedIds.size} (500ms/req)`
                            : 'Coletar Lote (Top 15)'}
                      </button>

                      {collectedSnapshotIds.length > 0 ? (
                        <>
                          {(() => {
                            const targetGame =
                              singleCopyTargetId !== null
                                ? collectedMap[singleCopyTargetId]
                                : undefined;
                            const targetLabel =
                              collectedSnapshotIds.length > 1 && targetGame
                                ? `${targetGame.home_team.short_name} vs ${targetGame.away_team.short_name}`
                                : null;
                            return (
                              <button
                                type="button"
                                onClick={handleCopyToolbarSingleJson}
                                title={
                                  targetGame
                                    ? `Copia apenas 1 partida isolada (${targetGame.home_team.name} vs ${targetGame.away_team.name}) pronta para colar no analisador`
                                    : 'Copia 1 partida isolada pronta para colar no analisador'
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                {copiedBatch ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                                    Copiado (1 jogo)
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span className="truncate max-w-[180px]">
                                      {targetLabel
                                        ? `Copiar JSON (${targetLabel})`
                                        : 'Copiar JSON'}
                                    </span>
                                  </>
                                )}
                              </button>
                            );
                          })()}
                          <button
                            type="button"
                            onClick={handleExportBatchJson}
                            title={
                              collectedSnapshotIds.length > 1
                                ? 'Baixa backup em lote como objeto indexado { total_partidas, partidas: { ... } } sem colchetes externos'
                                : 'Baixa o JSON unitário da partida coletada'
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {collectedSnapshotIds.length > 1
                              ? `Backup Lote JSON (${collectedSnapshotIds.length})`
                              : 'Baixar JSON (1)'}
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>

                  {selectionNotice ? (
                    <div className="px-4 pb-2 text-xs text-[#B45309]">
                      {selectionNotice}
                    </div>
                  ) : null}

                  {/* Secondary Status Filter & Active Count Row */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                      {(
                        [
                          { id: 'all', label: 'Todos Status' },
                          { id: 'live', label: 'Ao Vivo' },
                          { id: 'finished', label: 'Encerrados' },
                          { id: 'scheduled', label: 'Agendados' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setStatusFilter(tab.id)}
                          className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            statusFilter === tab.id
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      Exibindo {filteredGames.length} de {games.length} partidas
                    </span>
                  </div>
                </div>

                {/* Live SSE Batch Progress */}
                {collectProgress && isCollecting ? (
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">
                        Coletando /web/game/ com delay de 500ms entre requisições
                        {collectProgress.currentGameId
                          ? ` · gameId ${collectProgress.currentGameId}`
                          : ''}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600">
                        {collectProgress.index} / {collectProgress.total}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#EA580C] transition-all duration-200"
                        style={{
                          width: `${Math.round(
                            (collectProgress.index /
                              Math.max(1, collectProgress.total)) *
                              100
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                ) : null}

                {/* Games Data Table */}
                {isDiscovering ? (
                  <div className="p-4 space-y-2">
                    {Array.from({ length: 8 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="h-10 bg-slate-100 rounded animate-pulse"
                      />
                    ))}
                  </div>
                ) : filteredGames.length === 0 ? (
                  <div className="p-12 text-center space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Nenhuma partida encontrada para os filtros atuais
                    </h3>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      {onlyWithStats || onlyWithOdds || onlyWithPbp
                        ? 'Nenhuma partida no recorte atual possui a combinação selecionada de Estatísticas, Odds ou Play-by-Play.'
                        : 'Ajuste o filtro de status ou selecione outra data no painel lateral para consultar o endpoint /web/games/allscores/.'}
                    </p>
                    {onlyWithStats ||
                    onlyWithOdds ||
                    onlyWithPbp ||
                    statusFilter !== 'all' ||
                    selectedCompetitionId !== null ||
                    searchQuery ? (
                      <button
                        type="button"
                        onClick={() => {
                          setOnlyWithStats(false);
                          setOnlyWithOdds(false);
                          setOnlyWithPbp(false);
                          setStatusFilter('all');
                          setSelectedCompetitionId(null);
                          setSearchQuery('');
                        }}
                        className="inline-flex items-center px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        Ver Todos os Jogos ({games.length})
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500 font-medium bg-slate-50/70">
                          <th className="py-2.5 pl-4 pr-2 w-10">
                            <span className="sr-only">Selecionar</span>
                          </th>
                          <th className="py-2.5 px-3">Competição · País</th>
                          <th className="py-2.5 px-3">Confronto (Visitante @ Mandante)</th>
                          <th className="py-2.5 px-3 font-mono">Formato</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3">Disponibilidade</th>
                          <th className="py-2.5 px-3 text-right font-mono">
                            Placar
                          </th>
                          <th
                            className="py-2.5 px-3 text-right font-mono"
                            title="A descoberta não retorna odds; o total aparece após coletar a partida."
                          >
                            Total O/U*
                          </th>
                          <th className="py-2.5 pl-3 pr-4 text-right">
                            Pipeline
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {filteredGames.map((g) => {
                          const collected = collectedMap[g.game_id];
                          const isChecked = selectedIds.has(g.game_id);
                          const hasStatsAvail = g.has_stats || g.has_lineups;
                          const hasOddsAvail = g.has_bets || g.has_odds;
                          const hasPbpAvail = g.has_play_by_play;
                          return (
                            <tr
                              key={g.game_id}
                              className="h-11 hover:bg-slate-50 transition-colors"
                            >
                              <td className="pl-4 pr-2">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleSelectGame(g.game_id)}
                                  aria-label={`Selecionar partida ${g.away_name} vs ${g.home_name}`}
                                  className="w-4 h-4 accent-[#EA580C] rounded cursor-pointer"
                                />
                              </td>
                              <td className="px-3 max-w-[200px]">
                                <div className="truncate font-medium text-slate-900">
                                  {g.competition_name}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {g.country} ·{' '}
                                  <span className="font-mono tabular-nums">
                                    #{g.game_id}
                                  </span>
                                </div>
                              </td>
                              <td className="px-3 max-w-[260px]">
                                <div className="truncate text-slate-900 font-medium">
                                  {g.away_name}{' '}
                                  <span className="text-slate-400 font-normal">
                                    @
                                  </span>{' '}
                                  {g.home_name}
                                </div>
                              </td>
                              <td className="px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                {g.period_format}
                              </td>
                              <td className="px-3 whitespace-nowrap">
                                {renderStatusText(g)}
                              </td>
                              <td className="px-3 whitespace-nowrap font-mono text-[11px]">
                                <span
                                  className={
                                    hasStatsAvail
                                      ? 'text-[#15803D] font-semibold'
                                      : 'text-slate-300'
                                  }
                                >
                                  Stats
                                </span>
                                <span className="text-slate-300 mx-1">·</span>
                                <span
                                  className={
                                    hasOddsAvail
                                      ? 'text-slate-800 font-semibold'
                                      : 'text-slate-300'
                                  }
                                >
                                  Odds
                                </span>
                                <span className="text-slate-300 mx-1">·</span>
                                <span
                                  className={
                                    hasPbpAvail
                                      ? 'text-[#B45309] font-semibold'
                                      : 'text-slate-300'
                                  }
                                >
                                  PBP
                                </span>
                              </td>
                              <td className="px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                                {g.away_score !== null && g.home_score !== null
                                  ? `${g.away_score} - ${g.home_score}`
                                  : '—'}
                              </td>
                              <td className="px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                {(() => {
                                  const displayTotal =
                                    collected?.market_odds.linha_principal ??
                                    collected?.market_odds.total_line ??
                                    g.total_line;
                                  const bm = collected?.market_odds.bookmaker;
                                  return (
                                    <div>
                                      <div>
                                        {displayTotal !== null
                                          ? displayTotal
                                          : '—'}
                                      </div>
                                      {bm ? (
                                        <div className="text-[11px] font-sans text-slate-400">
                                          {bm}
                                        </div>
                                      ) : null}
                                    </div>
                                  );
                                })()}
                              </td>
                              <td className="pl-3 pr-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-3">
                                  {collected ? (
                                    collected.score_mismatch ? (
                                      <span
                                        title={`BOXSCORE_SCORE_MISMATCH: ${collected.home_team.short_name} Δ=${collected.integrity_details.home_delta ?? 0}, ${collected.away_team.short_name} Δ=${collected.integrity_details.away_delta ?? 0}`}
                                        className="inline-flex items-center gap-1 text-[#B91C1C] font-medium"
                                      >
                                        <AlertTriangle className="w-3.5 h-3.5" />
                                        Bloqueado (Δ{' '}
                                        {[
                                          collected.integrity_details.home_delta,
                                          collected.integrity_details.away_delta,
                                        ]
                                          .filter(
                                            (d): d is number =>
                                              typeof d === 'number' && d !== 0
                                          )
                                          .map((d) => (d > 0 ? `+${d}` : String(d)))
                                          .join('/') || '≠'}
                                        )
                                      </span>
                                    ) : collected.integrity_status ===
                                      'unverifiable' ? (
                                      <span className="inline-flex items-center gap-1 text-[#B45309] font-medium">
                                        <AlertTriangle className="w-3.5 h-3.5" />
                                        Não verificado
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
                                        <ShieldCheck className="w-3.5 h-3.5" />
                                        Normalizado
                                      </span>
                                    )
                                  ) : null}
                                  {snapshotMap[g.game_id] ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCopySingleSnapshot(g.game_id)
                                      }
                                      title="Copiar JSON unitário desta partida"
                                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                                    >
                                      {copiedRowGameId === g.game_id ? (
                                        <>
                                          <Check className="w-3.5 h-3.5 text-[#15803D]" />
                                          Copiado
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="w-3.5 h-3.5" />
                                          Copiar JSON
                                        </>
                                      )}
                                    </button>
                                  ) : null}
                                  <button
                                    type="button"
                                    onClick={() => handleInspectGame(g.game_id)}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-[#EA580C] hover:text-[#C2410C] cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    Inspecionar
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          ) : null}

          {activeTab === 'inspector' ? (
            <BoxscoreInspector
              game={inspectedGameId ? collectedMap[inspectedGameId] ?? null : null}
              snapshot={inspectedGameId ? snapshotMap[inspectedGameId] ?? null : null}
              rawPayload={inspectedGameId ? rawMap[inspectedGameId] ?? null : null}
              isLoading={isInspectingSingle}
              recorded={
                inspectedGameId
                  ? recordedSnapshotsMap[inspectedGameId] ?? {}
                  : {}
              }
              pregameAnchors={
                inspectedGameId
                  ? pregameAnchorsMap[inspectedGameId] ?? {
                      linha_total_pregame: '',
                      spread_pregame: '',
                    }
                  : { linha_total_pregame: '', spread_pregame: '' }
              }
              onChangePregameAnchors={handleChangePregameAnchors}
              onRefreshGame={(id) => handleInspectGame(id, true)}
              onRecordSnapshot={handleRecordSnapshot}
              onResetSnapshots={handleResetSnapshots}
              onSendToAiParser={(raw) => {
                setParserSeedJson(JSON.stringify(raw, null, 2));
                setActiveTab('parser');
              }}
            />
          ) : null}

          {activeTab === 'parser' ? (
            <UniversalParserView
              key={parserSeedJson ?? 'default'}
              initialRawJson={parserSeedJson}
            />
          ) : null}

          {activeTab === 'schema' ? <SchemaReferenceView /> : null}
        </main>
      </div>
    </div>
  );
}
