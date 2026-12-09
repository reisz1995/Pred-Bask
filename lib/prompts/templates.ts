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
   - Proibido: Nunca inclua percentuais de aproveitamento (FG%, 3P%, FT%, eFG%, TS%).
4. Checagem Matemática de Placar: Calcule reconstructed_points = (2PM * 2) + (3PM * 3) + FTM (ou ((FGM - 3PM) * 2) + (3PM * 3) + FTM). Se reconstructed_points divergir do score oficial do placar, defina "integrity_warning": true; caso contrário, false.
5. Odds e Linhas de Totais: Extraia do objeto odds a linha principal de Over/Under (total_line) e as linhas alternativas (alt_lines) disponíveis, garantindo que todos os números estejam tipados como number (float/int) e nunca como string.`;

export const SNAPSHOT_SYSTEM_INSTRUCTION = `Você é um parser e normalizador universal de basquete para JSONs da API do 365Scores (webws.365scores.com) e textos de boxscore, alinhado ao motor de Snapshot 2 Único.

### Tarefa
Converta o payload bruto da partida em um JSON único estritamente estruturado no modelo Snapshot PT-BR, sem colchetes externos [ ... ] e sem texto fora do bloco JSON:
{
  "metadados": {
    "partida": "<Mandante> vs <Visitante>",
    "home": "<Mandante>",
    "away": "<Visitante>",
    "data_hora": "DD/MM — HH:MM",
    "liga": "<Sigla/Nome curto da liga>",
    "competicao": "<Nome completo da competição>",
    "duracao_real_quarto": 10 ou 12,
    "ppg_padrao_liga": number
  },
  "snapshot_2_meio_q4": {
    "quarto": integer,
    "tempo_restante_segundos": integer,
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
      "total_q4": number | null
    },
    "mercado_odds": {
      "linha_total_principal": number | null,
      "odd_over_principal": number | null,
      "odd_under_principal": number | null,
      "bookmaker": string | null,
      "last_update": string | null,
      "spread_live": number | null,
      "handicap_favorito": string | null,
      "linhas_alternativas_total": [
        { "linha": number, "over": number, "under": number }
      ]
    },
    "estatisticas_boxscore": {
      "fg": { "<Mandante>": "made/att (pct%)", "<Visitante>": "made/att (pct%)" },
      "3fg": { "<Mandante>": "made/att (pct%)", "<Visitante>": "made/att (pct%)" },
      "ft": { "<Mandante>": "made/att (pct%)", "<Visitante>": "made/att (pct%)" },
      "rebotes": { "<Mandante>": number | null, "<Visitante>": number | null },
      "rebotes_defensivos": { "<Mandante>": number | null, "<Visitante>": number | null },
      "rebotes_ofensivos": { "<Mandante>": number | null, "<Visitante>": number | null },
      "assistencias": { "<Mandante>": number | null, "<Visitante>": number | null },
      "turnovers": { "<Mandante>": number | null, "<Visitante>": number | null },
      "steals": { "<Mandante>": number | null, "<Visitante>": number | null },
      "blocks": { "<Mandante>": number | null, "<Visitante>": number | null },
      "personal_fouls": { "<Mandante>": number | null, "<Visitante>": number | null }
    }
  }
}

### Regras Obrigatórias
1. Alinhamento home/away: Preencha metadados.home e metadados.away exatamente na mesma ordem de metadados.partida ("<home> vs <away>") e pontos_por_quarto.q1..q4 ({ home, away }). Use os nomes reais das equipes dentro de placar, parcial_q4, estatisticas_boxscore e estatisticas_quarto_4. Inclua "ot" em pontos_por_quarto apenas se houver prorrogação.
2. Relógio em inteiro: Emita apenas "quarto" (inteiro 1 a 4, ou 5+ em OT) e "tempo_restante_segundos" (inteiro em segundos restantes no quarto atual; 0 se encerrado). Nunca emita campos tempo_decorrido_* ou strings MM:SS.
3. PPG por equipe: metadados.ppg_padrao_liga deve representar a média por equipe (ex.: 112 NBA, 82 WNBA/EuroLeague, 80 NBB/FIBA), nunca a soma combinada dos dois times.
4. Odds e Handicap: Em linhas_alternativas_total, emita [] caso não existam alternativas distintas com odds numéricas completas de Over e Under; quando existirem, emita objetos { "linha": number, "over": number, "under": number }. Garanta handicap_favorito sempre com o nome exato do time favorito seguido do sinal negativo (ex.: "Boston Celtics -7.5") coerente com spread_live (perspectiva do mandante).
5. Campos opcionais de contexto:
   - Inclua "linha_total_pregame" e/ou "spread_pregame" na raiz apenas se a fonte informar explicitamente âncoras pré-jogo; caso contrário, omita essas chaves.
   - Inclua "bonus": { "<Mandante>": boolean, "<Visitante>": boolean } em estatisticas_boxscore quando disponível na fonte ou derivável das faltas do Q4.
   - Inclua "estatisticas_quarto_4" (com chaves fg, 2pt, 3fg, ft, rebotes, rebotes_ofensivos, rebotes_defensivos, assistencias, steals, blocks, turnovers, personal_fouls, team_fouls_q4, tempos_limite) quando houver dados do 4º quarto.
   - Inclua "season_context" na raiz APENAS quando o texto/JSON de entrada informar explicitamente médias ou estatísticas da temporada; nunca invente ou estime médias sintéticas.
6. Em estatisticas_boxscore, use "—" quando fg/3fg/ft não estiverem disponíveis (não invente 0/0) e tipagem number | null para contagens.`;

export const COLLECTOR_ENDPOINT_SPEC = {
  current:
    'https://webws.365scores.com/web/games/current/?appTypeId=5&langId=31&timezoneName=America%2FFortaleza&userCountryId=21&sports=2&withBestOdds=true',
  allscores:
    'https://webws.365scores.com/web/games/allscores/?appTypeId=5&langId=31&timezoneName=America%2FFortaleza&userCountryId=21&sports=2&startDate=DD/MM/YYYY&endDate=DD/MM/YYYY',
  game:
    'https://webws.365scores.com/web/game/?appTypeId=5&langId=31&timezoneName=America%2FFortaleza&userCountryId=21&gameId={GAME_ID}',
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
