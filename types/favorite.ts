export type FavoriteGameStatus =
  | 'live'
  | 'finished'
  | 'scheduled'
  | 'postponed'
  | 'unknown';

export interface FavoriteSnapshot {
  capturedAt: string;
  clock?: string;
  payload: Record<string, unknown>;
}

export interface FavoriteGame {
  gameId: string;
  league: string;
  country?: string | null;
  format: string;
  homeTeam: string;
  awayTeam: string;
  status: FavoriteGameStatus;
  lastScore?: {
    home: number;
    away: number;
  } | null;
  preGameTotal?: number | null;
  preGameSpread?: number | null;
  snapshots?: {
    q4Start?: FavoriteSnapshot | null;
    q4Mid?: FavoriteSnapshot | null;
  };
  notes?: string | null;
  addedAt?: unknown;
  updatedAt?: unknown;
}
