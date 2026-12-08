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
}

export interface NormalizedTeamStats {
  id: number;
  name: string;
  short_name: string;
  score: number | null;
  quarter_scores: QuarterScores;
  boxscore_volume: BoxscoreVolume;
  reconstructed_points: number | null;
  score_mismatch: boolean;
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
  alt_lines: AltTotalLine[];
}

export interface NormalizedBasketballGame {
  game_id: number;
  competition_id: number | null;
  competition_name: string;
  country: string;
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
  integrity_details: {
    home_official: number | null;
    home_reconstructed: number | null;
    away_official: number | null;
    away_reconstructed: number | null;
  };
  market_odds: MarketOdds;
}

export interface DiscoveredCompetition {
  id: number;
  name: string;
  country: string;
  game_count: number;
}

export interface DiscoveredGameSummary {
  game_id: number;
  competition_id: number | null;
  competition_name: string;
  country: string;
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
