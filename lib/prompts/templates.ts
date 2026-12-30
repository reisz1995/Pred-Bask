export const PARSER_SYSTEM_INSTRUCTION = `Você é um parser e normalizador universal de estatísticas de basquete para JSONs da API do 365Scores (webws.365scores.com).

### Tarefa
Receba o JSON bruto de /web/games/ ou /web/game/ de qualquer liga de basquete do mundo (NBA, EuroLeague, FIBA, NBB, WNBL, ligas nacionais) e converta-o estritamente em um JSON padronizado no formato NBA, sem texto ou explicações fora do bloco JSON.

### Regras de Normalização e Auditoria
1. Metadados da Partida: Extraia game_id, competition (nome da liga), status, tempo restante (clock), period_format (4x10 ou 4x12), e identifique home (mandante) e away (visitante).
2. Parciais por Período: Padronize os pontos de cada período em Q1, Q2, Q3, Q4 e OT (somando prorrogações se houver mais de uma).
3. Unificação de Métricas de Volume (Sem Aproveitamento):
   Mapeie os campos do array statistics (independentemente do idioma ou sigla da liga) para as seguintes chaves numéricas (int ou null se ausente):
   - FGM, FGA (arremessos de quadra totais convertidos e tentados; se a fonte der apenas 2P e 3P separados, calcule FGM = 2PM + 3PM e FGA = 2PA + 3PA)
   - 2PM, 2PA, 3PM, 3PA, FTM, FTA
   - OREB, DREB, REB, AST, TO, STL, BLK, PF
   - SECOND_CHANCE_PTS (pontos de segunda chance), PTS_IN_PAINT (pontos no garrafão), FAST_BREAK_PTS (pontos de contra-ataque), PTS_OFF_TO (pontos pós turnovers), BIGGEST_LEAD (maior vantagem), TECH_FOULS (faltas técnicas), FLAGRANT_FOULS (faltas flagrantes / sem bola)
   - Proibido: Nunca inclua percentuais de aproveitamento (FG%, 3P%, FT%, eFG%, TS%).
4. Checagem Matemática de Placar: Calcule reconstructed_points = (2PM * 2) + (3PM * 3) + FTM (ou ((FGM - 3PM) * 2) + (3PM * 3) + FTM). Se reconstructed_points divergir do score oficial do placar, defina "integrity_warning": true; caso contrário, false.
5. Odds e Linhas de Totais: Extraia do objeto odds a linha principal de Over/Under (total_line) e as linhas alternativas (alt_lines) disponíveis, garantindo que todos os números estejam tipados como number (float/int) e nunca como string.`;

export const SNAPSHOT_SYSTEM_INSTRUCTION = `Você é um parser e normalizador universal de basquete para JSONs da API do 365Scores (webws.365scores.com) e textos de boxscore, alinhado ao contrato limpo e auditável do motor com par S1 (fim do Q3) + S2 (atual/Q4).

### Tarefa
Converta o payload bruto da partida em um JSON único limpo e sem redundâncias, sem colchetes externos [ ... ] e sem texto fora do bloco JSON:
{
  "metadados": {
    "game_id": string | null,
    "partida": "<Mandante> vs <Visitante>",
    "home": "<Mandante>",
    "away": "<Visitante>",
    "liga": "<Sigla/Nome curto da liga>",
    "competicao": "<Nome completo da competição>",
    "ginasio": string | null,
    "data_hora": "YYYY-MM-DD HH:MM",
    "duracao_real_quarto": 10 ou 12,
    "pace_base_min": 40 ou 48,
    "pace_base_min_source": "derived_from_duracao_real_quarto",
    "ppg_padrao_liga": number,
    "season_baseline_por_equipe": number
  },
  "linha_total_pregame": number | null,
  "spread_pregame": number | null,
  "quantitative_context": {
    "market": {
      "linha_total_pregame": number | null,
      "spread_pregame": number | null,
      "spread_pregame_team": string | null,
      "handicap_favorito_pregame": string | null,
      "linha_total_live": number | null,
      "spread_live": number | null,
      "spread_live_team": string | null,
      "handicap_favorito": string | null
    },
    "s1_boundary_status": "OK" | "MISSING_PRE_Q4" | "UNAVAILABLE_NO_Q3_STATS" | "RECONSTRUCTED",
    "snapshot_timestamp": "ISO-8601"
  },
  "season_context": {
    "tipo": "SEASON_STATS" | "LEAGUE_BASELINE",
    "team_a": {
      "nome": "<Mandante>",
      "gp": number | null,
      "w": number | null,
      "l": number | null,
      "w_pct": number | null,
      "ppg": number,
      "pontos_permitidos": number,
      "points_allowed_per_game": number,
      "saldo_pts_pg": number | null,
      "season": string | null,
      "fonte": string
    },
    "team_b": {
      "nome": "<Visitante>",
      "gp": number | null,
      "w": number | null,
      "l": number | null,
      "w_pct": number | null,
      "ppg": number,
      "pontos_permitidos": number,
      "points_allowed_per_game": number,
      "saldo_pts_pg": number | null,
      "season": string | null,
      "fonte": string
    }
  } | null,
  "snapshot_1_inicio_q4": { /* Opcional: omitido antes do fim do Q3. Retrato exato acumulado Q1+Q2+Q3 (relógio cheio Q4, decorrido 0, q4 null, sem OT e sem estatisticas_quarto_4). */ },
  "snapshot_2_meio_q4": {
    "timestamp": "ISO-8601",
    "quarto": integer | null,
    "tempo_restante_segundos": integer,
    "tempo_restante_min": number,
    "tempo_decorrido_q4_min": number,
    "delta_seconds": integer | null,
    "origem_captura": string | null,
    "captura_tardia": boolean | null,
    "origem_mercado": string | null,
    "mercado_observado_em": "ISO-8601" | null,
    "posse_de_bola": "<Mandante>" | "<Visitante>" | null,
    "placar": { "<Mandante>": number | null, "<Visitante>": number | null, "total_acumulado": number | null },
    "pontos_por_quarto": {
      "q1": { "home": number | null, "away": number | null },
      "q2": { "home": number | null, "away": number | null },
      "q3": { "home": number | null, "away": number | null },
      "q4": { "home": number | null, "away": number | null }
    },
    "parcial_q4": {
      "<Mandante>": number | null,
      "<Visitante>": number | null,
      "total": number | null,
      "total_q4": number | null,
      "minutos_decorridos_q4": number,
      "ritmo_q4_pts_min": number | null
    },
    "mercado_odds": {
      "linha_total_principal": number | null,
      "odd_over_principal": number | null,
      "odd_under_principal": number | null,
      "vig_principal": number | null,
      "spread_live": number | null,
      "handicap_favorito": string | null,
      "odd_ml_favorito": number | null,
      "odd_ml_azao": number | null,
      "vig_ml": number | null,
      "ml_availability_status": "OK" | "PARTIAL" | "UNAVAILABLE",
      "linhas_alternativas_total": [
        { "linha": number, "over": number, "under": number }
      ],
      "linhas_alternativas_total_status": "OK" | "EMPTY_NO_TWO_SIDED_LINES"
    },
    "estatisticas_boxscore": {
      "boxscore_source": string | null,
      "pbp_source": string | null,
      "bonus_source": string | null,
      "fg": { "<Mandante>": "made/att (pct%)", "<Visitante>": "made/att (pct%)" },
      "3fg": { "<Mandante>": "made/att (pct%)", "<Visitante>": "made/att (pct%)" },
      "ft": { "<Mandante>": "made/att (pct%)", "<Visitante>": "made/att (pct%)" },
      "rebotes": { "<Mandante>": number | null, "<Visitante>": number | null },
      "rebotes_ofensivos": { "<Mandante>": number | null, "<Visitante>": number | null },
      "rebotes_defensivos": { "<Mandante>": number | null, "<Visitante>": number | null },
      "assistencias": { "<Mandante>": number | null, "<Visitante>": number | null },
      "turnovers": { "<Mandante>": number | null, "<Visitante>": number | null },
      "steals": { "<Mandante>": number | null, "<Visitante>": number | null },
      "blocks": { "<Mandante>": number | null, "<Visitante>": number | null },
      "personal_fouls": { "<Mandante>": number | null, "<Visitante>": number | null },
      "team_fouls_q4": { "<Mandante>": number | null, "<Visitante>": number | null },
      "second_chance_points": { "<Mandante>": number | null, "<Visitante>": number | null },
      "points_in_paint": { "<Mandante>": number | null, "<Visitante>": number | null },
      "fastbreak_points": { "<Mandante>": number | null, "<Visitante>": number | null },
      "points_off_turnovers": { "<Mandante>": number | null, "<Visitante>": number | null },
      "technical_fouls": { "<Mandante>": number | null, "<Visitante>": number | null },
      "flagrant_fouls": { "<Mandante>": number | null, "<Visitante>": number | null },
      "maior_vantagem_pts": { "<Mandante>": number | null, "<Visitante>": number | null }
    }
  }
}

### Regras Obrigatórias
1. Whitelist e zero redundância: NUNCA inclua bookmaker, last_update, linha_total_secundaria_*, odd_*_secundaria, referencia_tempo_restante_segundos, duplicatas equipe_a/equipe_b em season_context, nem métricas avançadas inventadas (pie, off_rtg, def_rtg, net_rtg, pace, ts_pct, mu_mkt, sigma_mkt).
2. Par S1 + S2 (Fim Q3 + Q4): Emita snapshot_1_inicio_q4 apenas após o encerramento do 3º quarto, com placar Q1+Q2+Q3, tempo_restante_segundos = duracao_real_quarto * 60, tempo_decorrido_q4_min = 0, q4 null, sem ot e sem estatisticas_quarto_4. Antes do fim do Q3, omita snapshot_1_inicio_q4.
3. Formato de data e alinhamento: metadados.data_hora deve usar estritamente "YYYY-MM-DD HH:MM". Use "<Mandante> vs <Visitante>" em metadados.partida na mesma ordem { home, away } de metadados e pontos_por_quarto.q1..q4 (adicione "ot" apenas em S2 se houver prorrogação).
4. Cálculo determinístico de tempo, ritmo e delta:
   - pace_base_min = duracao_real_quarto * 4 (40 ou 48).
   - tempo_restante_segundos: inteiro em segundos restantes no quarto atual (0 se encerrado).
   - tempo_restante_min = round(tempo_restante_segundos / 60, 2).
   - tempo_decorrido_q4_min = round(duracao_real_quarto - tempo_restante_min, 2) (0 se antes do Q4 ou em S1).
   - delta_seconds: segundos decorridos entre S1 e S2 (apenas em S2 quando houver S1).
   - parcial_q4.minutos_decorridos_q4 = tempo_decorrido_q4_min.
   - parcial_q4.ritmo_q4_pts_min = round(total_q4 / minutos_decorridos_q4, 2) quando minutos_decorridos_q4 > 0.
5. Chaves explícitas e auditoria: Sempre inclua "linha_total_pregame", "spread_pregame", "quantitative_context" e "season_context" na raiz. Em season_context use apenas { tipo, team_a, team_b } (sem equipe_a/equipe_b). Quando disponível em S2 com S1, mantenha os campos de auditoria Q4 (s2_s1_vs_q4_stat_auditavel, pbp_correction_detected, q4_delta_divergences, q4_rebound_physics_auditavel).
6. Invariante aritmética e ordenação do boxscore: Em estatisticas_boxscore, ordene SEMPRE rebotes_ofensivos antes de rebotes_defensivos e verifique se ((FGM - 3PM) * 2) + (3PM * 3) + FTM == placar[time] tanto em S1 quanto em S2. Use chaves em inglês canônico (second_chance_points, points_in_paint, fastbreak_points, points_off_turnovers, technical_fouls, flagrant_fouls) e "—" quando fg/3fg/ft não estiverem disponíveis.
7. PPG por equipe e Odds: metadados.ppg_padrao_liga é por equipe (ex.: 112 NBA, 82 WNBA/EuroLeague/Eurocup, 80 NBB/FIBA). Em linhas_alternativas_total, emita [] ou objetos { "linha": number, "over": number, "under": number }, com linhas_alternativas_total_status ("OK" ou "EMPTY_NO_TWO_SIDED_LINES"). Calcule vig_principal e vig_ml quando houver odds bilaterais, e garanta handicap_favorito como "<Time Favorito> -X.X".`;

export const COLLECTOR_ENDPOINT_SPEC = {
  current:
    'https://webws.365scores.com/web/games/current/?appTypeId=5&langId=31&timezoneName=America%2FFortaleza&userCountryId=21&sports=2&withBestOdds=true',
  allscores:
    'https://webws.365scores.com/web/games/allscores/?appTypeId=5&langId=31&timezoneName=America%2FFortaleza&userCountryId=21&sports=2&startDate=DD/MM/YYYY&endDate=DD/MM/YYYY',
  game:
    'https://webws.365scores.com/web/game/?appTypeId=5&langId=31&timezoneName=America%2FFortaleza&userCountryId=21&gameId={GAME_ID}',
  gameStats:
    'https://webws.365scores.com/web/game/stats/?appTypeId=5&langId=31&timezoneName=America%2FFortaleza&userCountryId=21&games={GAME_ID}',
  betsLines:
    'https://webws.365scores.com/web/bets/lines/?appTypeId=5&langId=31&timezoneName=America%2FFortaleza&userCountryId=1&games={GAME_ID}&withAllLines=true',
  standings:
    'https://webws.365scores.com/web/standings/?appTypeId=5&langId=31&timezoneName=America%2FFortaleza&userCountryId=21&competitions={COMPETITION_ID}&live=false',
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    Origin: 'https://www.365scores.com',
    Referer: 'https://www.365scores.com/',
  },
};

export const SAMPLE_365_RAW_GAME = {
  game: {
    id: 4192831,
    sportId: 2,
    competitionId: 103,
    competitionDisplayName: 'EuroLeague',
    countryId: 99,
    countryName: 'Europa',
    statusGroup: 4,
    statusText: 'Encerrado',
    gameTimeDisplay: '00:00',
    stages: [
      { id: 1, shortName: '1º Q', homeCompetitorScore: 24, awayCompetitorScore: 21 },
      { id: 2, shortName: '2º Q', homeCompetitorScore: 19, awayCompetitorScore: 22 },
      { id: 3, shortName: '3º Q', homeCompetitorScore: 26, awayCompetitorScore: 18 },
      { id: 4, shortName: '4º Q', homeCompetitorScore: 20, awayCompetitorScore: 23 },
    ],
    homeCompetitor: {
      id: 1120,
      name: 'Real Madrid',
      symbolicName: 'RMB',
      score: 89,
      statistics: [
        { name: '2 Pontos', value: '21/38 (55%)' },
        { name: '3 Pontos', value: '11/28 (39%)' },
        { name: 'Lances Livres', value: '14/17 (82%)' },
        { name: 'Rebotes Ofensivos', value: '9' },
        { name: 'Rebotes Defensivos', value: '25' },
        { name: 'Rebotes', value: '34' },
        { name: 'Assistências', value: '22' },
        { name: 'Turnovers', value: '11' },
        { name: 'Roubos de Bola', value: '7' },
        { name: 'Tocos', value: '4' },
        { name: 'Faltas', value: '18' },
      ],
    },
    awayCompetitor: {
      id: 1134,
      name: 'Panathinaikos',
      symbolicName: 'PAO',
      score: 84,
      statistics: [
        { name: '2 Pontos', value: '19/35 (54%)' },
        { name: '3 Pontos', value: '10/27 (37%)' },
        { name: 'Lances Livres', value: '16/20 (80%)' },
        { name: 'Rebotes Ofensivos', value: '7' },
        { name: 'Rebotes Defensivos', value: '23' },
        { name: 'Rebotes', value: '30' },
        { name: 'Assistências', value: '19' },
        { name: 'Turnovers', value: '13' },
        { name: 'Roubos de Bola', value: '6' },
        { name: 'Tocos', value: '2' },
        { name: 'Faltas', value: '20' },
      ],
    },
    odds: [
      {
        lineTypeName: 'Total',
        isMain: true,
        line: '168.5',
        options: [
          { name: 'Mais de 168.5', rate: '1.90' },
          { name: 'Menos de 168.5', rate: '1.90' },
        ],
      },
      {
        lineTypeName: 'Total',
        isMain: false,
        line: '170.5',
        options: [
          { name: 'Mais de 170.5', rate: '2.15' },
          { name: 'Menos de 170.5', rate: '1.68' },
        ],
      },
    ],
  },
};
