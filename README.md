# Pred/Bask — Coletor Multi-Ligas de Basquete

O **Pred/Bask** é um sistema web profissional desenvolvido em Next.js (App Router) e TypeScript para coleta, normalização universal, auditoria matemática e auditoria por IA de estatísticas de basquete em nível global. O sistema consome a API interna do **365Scores** (`sports=2`) e integra a **The Odds API v4** para anexar linhas de Totais (Over/Under) com suporte a múltiplas competições (NBA, WNBA, EuroLeague, NBB, FIBA, ligas europeias e asiáticas).

---

## 🚀 Principais Funcionalidades

1. **Descoberta Multi-Liga Global (`sports=2`)**:
   - Varredura de partidas ativas, agendadas ou encerradas do dia (ou intervalo personalizado de datas).
   - Filtros combináveis por **Estatísticas Disponíveis**, **Com Odds** e **Com Play-by-Play**.
2. **Coleta Detalhada com Pipeline Sequencial**:
   - Requisições controladas (delay de 500ms entre chamadas e retry automático) ao endpoint `/web/game/`.
   - Normalização automática de estatísticas e boxscores de volume para o **formato padrão NBA** (reconstrução de 2PM/2PA, eliminação de percentuais redundantes e auditoria de integridade matemática).
3. **Integração com The Odds API v4 (Coleta em Lote)**:
   - Consulta restrita às ligas selecionadas no lote para otimização de créditos.
   - Seleção de linhas principais de Totais (`markets=totals`) com rota primária na **Pinnacle** e fallback automático para outras casas europeias disponíveis.
   - Pareamento inteligente de equipes (fuzzy match) com validação de proximidade de horário (janela de 2 horas) e registro de cota (`x-requests-remaining`).
4. **Gravador de Snapshots de Q4**:
   - Captura de parciais e estatísticas exatas nos momentos críticos da partida (Início e Meio do 4º Quarto) em formato JSON padronizado.
   - Botões habilitados apenas com jogo ao vivo no 4º quarto; as capturas ficam no estado do workspace e entram no JSON exportado do lote.
   - A coleta em lote busca play-by-play dos jogos ao vivo, então `estatisticas_quarto_4`, posse de bola, corrida e trocas de liderança também aparecem no lote.
5. **Parser Universal com Google Gemini**:
   - Auditoria e normalização de payloads brutos em JSON utilizando o SDK `@google/genai` com instruções de sistema estritas.

---

## 🛠️ Tecnologias Utilizadas

- **Framework**: Next.js 15+ (App Router, Server Actions & API Routes)
- **Linguagem**: TypeScript
- **Estilização**: Tailwind CSS v4 + Tailwind Typography
- **Ícones**: Lucide React
- **IA**: `@google/genai` (SDK oficial do Gemini)

---

## ⚙️ Configuração e Execução

### 1. Variáveis de Ambiente
Duplique o arquivo `.env.example` para `.env` e configure suas chaves (opcionais, o sistema funciona com dados do 365Scores caso as chaves não estejam presentes):

```env
GEMINI_API_KEY="seu_gemini_api_key_aqui"
THE_ODDS_API_KEY="seu_the_odds_api_key_aqui"

# Opcionais
GEMINI_MODEL="gemini-4-hydrogen"   # sobrescreve o modelo padrão do parser
PREDBASK_API_TOKEN=""              # se definido, exige Bearer/x-api-key nas rotas
NEXT_PUBLIC_PREDBASK_API_TOKEN=""  # mesmo valor acima, para a UI enviar o token
```

> A descoberta (`/web/games/current`) não retorna odds. A coluna **Total O/U** e o filtro **Com Odds** usam apenas os sinais `hasBets`/`hasOdds`; a linha real de total aparece após coletar a partida.

### 2. Instalação de Dependências
O projeto usa **Bun** (há `bun.lock` versionado):

```bash
bun install
```

### 3. Ambiente de Desenvolvimento
```bash
bun run dev
```
O aplicativo estará acessível em `http://localhost:3000`.

---

## 📄 Licença
Uso exclusivo e privado para automação e análise estatística de basquete.
