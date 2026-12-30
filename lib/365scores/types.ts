export interface QuarterScores {
  Q1: number | null;
  Q2: number | null;
  Q3: number | null;
  Q4: number | null;
  OT: number | null;
}

export interface BoxscoreVolume {
  FGM: number | null;
  FGA: number | null;
  '2PM': number | null;
  '2PA': number | null;
  '3PM': number | null;
  '3PA': number | null;
  FTM: number | null;
  FTA: number | null;
  OREB: number | null;
  DREB: number | null;
  REB: number | null;
  AST: number | null;
  TO: number | null;
  STL: number | null;
  BLK: number | null;
  PF: number | null;
  SECOND_CHANCE_PTS: number | null;
  PTS_IN_PAINT: number | null;
  FAST_BREAK_PTS: number | null;
  PTS_OFF_TO: number | null;
  BIGGEST_LEAD: number | null;
  TECH_FOULS: number | null;
  FLAGRANT_FOULS: number | null;
}

export type IntegrityStatus = 'ok' | 'mismatch' | 'unverifiable';
export type BoxscoreSource = 'team' | 'players' | 'none';

export interface NormalizedTeamStats {
  id: number;
  name: string;
  short_name: string;
  score: number | null;
  quarter_scores: QuarterScores;
  boxscore_volume: BoxscoreVolume;
  reconstructed_points: number | null;
  score_mismatch: boolean;
  /** Diferença exata (reconstruído - oficial), ex: -3 ou -6. */
  score_delta?: number | null;
  /** Onde o volume foi obtido (estatísticas do time ou soma dos jogadores). */
  boxscore_source?: BoxscoreSource;
  /** true quando o volume cobre todos os pontos oficiais do time. */
  boxscore_complete?: boolean;
  /** Soma de "Pontos" dos jogadores, quando disponível. */
  player_points_sum?: number | null;
  integrity_status?: IntegrityStatus;
}

export interface AltTotalLine {
  line: number;
  over_odds: number | null;
  under_odds: number | null;
}

export interface MarketOdds {
  total_line: number | null;
  over_odds: number | null;
  under_odds: number | null;
  linha_principal: number | null;
  odd_over: number | null;
  odd_under: number | null;
  bookmaker: string | null;
  last_update: string | null;
  source?: 'the_odds_api' | '365scores_bets_lines' | '365scores_feed' | 'indisponivel';
  home_ml_odds?: number | null;
  away_ml_odds?: number | null;
  alt_lines: AltTotalLine[];
}

export interface NormalizedBasketballGame {
  game_id: number;
  competition_id: number | null;
  competition_name: string;
  country: string;
  venue?: string | null;
  start_time: string | null;
  status: 'scheduled' | 'live' | 'finished' | 'postponed' | 'unknown';
  status_label: string;
  period_format: '4x10' | '4x12';
  current_stage: string | null;
  clock: string | null;
  home_team: NormalizedTeamStats;
  away_team: NormalizedTeamStats;
  score_mismatch: boolean;
  integrity_warning: boolean;
  /** ok = auditado e batendo; mismatch = divergência real; unverifiable = dados insuficientes. */
  integrity_status?: IntegrityStatus;
  integrity_details: {
    home_official: number | null;
    home_reconstructed: number | null;
    home_delta?: number | null;
    away_official: number | null;
    away_reconstructed: number | null;
    away_delta?: number | null;
    integrity_codes?: string[];
    home_boxscore_source?: BoxscoreSource;
    away_boxscore_source?: BoxscoreSource;
    home_boxscore_complete?: boolean;
    away_boxscore_complete?: boolean;
    home_player_points_sum?: number | null;
    away_player_points_sum?: number | null;
  };
  market_odds: MarketOdds;
}

export interface DiscoveredCompetition {
  id: number;
  name: string;
  country: string;
  game_count: number;
  is_professional?: boolean;
}

export interface DiscoveredGameSummary {
  game_id: number;
  competition_id: number | null;
  competition_name: string;
  country: string;
  is_professional?: boolean;
  start_time: string | null;
  status: 'scheduled' | 'live' | 'finished' | 'postponed' | 'unknown';
  status_label: string;
  period_format: '4x10' | '4x12';
  current_stage: string | null;
  clock: string | null;
  home_name: string;
  home_short_name: string;
  home_score: number | null;
  away_name: string;
  away_short_name: string;
  away_score: number | null;
  total_line: number | null;
  has_odds: boolean;
  has_stats: boolean;
  has_lineups: boolean;
  has_bets: boolean;
  has_play_by_play: boolean;
}
