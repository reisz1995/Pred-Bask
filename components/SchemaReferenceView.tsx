'use client';

import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import {
  COLLECTOR_ENDPOINT_SPEC,
  PARSER_SYSTEM_INSTRUCTION,
  SNAPSHOT_SYSTEM_INSTRUCTION,
} from '@/lib/prompts/templates';

export default function SchemaReferenceView() {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-6">
      {/* Endpoints & Headers */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <h2 className="text-lg font-semibold text-slate-900">
          Endpoints 365Scores (sports=2) &amp; Cabeçalhos Obrigatórios
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Configuração utilizada pelo coletor do servidor para descoberta
          multi-liga e coleta detalhada com delay de 500ms e retry automático.
        </p>

        <div className="mt-5 space-y-4">
          <div className="border border-slate-200 rounded-md p-4">
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-semibold text-slate-900">
                Índice Global de Jogos Atuais (sports=2)
              </span>
              <button
                type="button"
                onClick={() =>
                  handleCopy('current', COLLECTOR_ENDPOINT_SPEC.current)
                }
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                {copiedId === 'current' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar URL
                  </>
                )}
              </button>
            </div>
            <p className="mt-2 font-mono text-xs text-slate-700 break-all bg-slate-50 p-2.5 rounded">
              GET {COLLECTOR_ENDPOINT_SPEC.current}
            </p>
          </div>

          <div className="border border-slate-200 rounded-md p-4">
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-semibold text-slate-900">
                Filtro por Período (allscores)
              </span>
              <button
                type="button"
                onClick={() =>
                  handleCopy('allscores', COLLECTOR_ENDPOINT_SPEC.allscores)
                }
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                {copiedId === 'allscores' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar URL
                  </>
                )}
              </button>
            </div>
            <p className="mt-2 font-mono text-xs text-slate-700 break-all bg-slate-50 p-2.5 rounded">
              GET {COLLECTOR_ENDPOINT_SPEC.allscores}
            </p>
          </div>

          <div className="border border-slate-200 rounded-md p-4">
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-semibold text-slate-900">
                Detalhes, Boxscore e Estatísticas da Partida
              </span>
              <button
                type="button"
                onClick={() => handleCopy('game', COLLECTOR_ENDPOINT_SPEC.game)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                {copiedId === 'game' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar URL
                  </>
                )}
              </button>
            </div>
            <p className="mt-2 font-mono text-xs text-slate-700 break-all bg-slate-50 p-2.5 rounded">
              GET {COLLECTOR_ENDPOINT_SPEC.game}
            </p>
          </div>

          <div className="border border-slate-200 rounded-md p-4">
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-semibold text-slate-900">
                Estatísticas Oficiais por Equipe &amp; Quartos Q1–Q4 (game/stats)
              </span>
              <button
                type="button"
                onClick={() =>
                  handleCopy('gameStats', COLLECTOR_ENDPOINT_SPEC.gameStats)
                }
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                {copiedId === 'gameStats' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar URL
                  </>
                )}
              </button>
            </div>
            <p className="mt-2 font-mono text-xs text-slate-700 break-all bg-slate-50 p-2.5 rounded">
              GET {COLLECTOR_ENDPOINT_SPEC.gameStats}
            </p>
          </div>

          <div className="border border-slate-200 rounded-md p-4">
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-semibold text-slate-900">
                Linhas de Odds, Totais Alternativos e Spread (bets/lines)
              </span>
              <button
                type="button"
                onClick={() =>
                  handleCopy('betsLines', COLLECTOR_ENDPOINT_SPEC.betsLines)
                }
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                {copiedId === 'betsLines' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar URL
                  </>
                )}
              </button>
            </div>
            <p className="mt-2 font-mono text-xs text-slate-700 break-all bg-slate-50 p-2.5 rounded">
              GET {COLLECTOR_ENDPOINT_SPEC.betsLines}
            </p>
          </div>

          <div className="border border-slate-200 rounded-md p-4">
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-semibold text-slate-900">
                Classificação e Médias da Temporada (season_context)
              </span>
              <button
                type="button"
                onClick={() =>
                  handleCopy('standings', COLLECTOR_ENDPOINT_SPEC.standings)
                }
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                {copiedId === 'standings' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar URL
                  </>
                )}
              </button>
            </div>
            <p className="mt-2 font-mono text-xs text-slate-700 break-all bg-slate-50 p-2.5 rounded">
              GET {COLLECTOR_ENDPOINT_SPEC.standings}
            </p>
          </div>

          <div className="border border-slate-200 rounded-md p-4">
            <span className="text-xs font-semibold text-slate-900">
              Cabeçalhos HTTP Obrigatórios
            </span>
            <pre className="mt-2 font-mono text-xs text-slate-100 bg-[#0F172A] p-3.5 rounded overflow-x-auto">
              {JSON.stringify(COLLECTOR_ENDPOINT_SPEC.headers, null, 2)}
            </pre>
          </div>
        </div>
      </section>

      {/* Snapshot PT-BR systemInstruction */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              systemInstruction — Snapshot PT-BR (S1 Fim Q3 + S2 Q4)
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Contrato estrutural utilizado pelo modo Snapshot PT-BR da rota
              /api/parser e pelo serializador do Coletor.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              handleCopy('snapshot_sysinst', SNAPSHOT_SYSTEM_INSTRUCTION)
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedId === 'snapshot_sysinst' ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#15803D]" />
                Copiado
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copiar Prompt Snapshot
              </>
            )}
          </button>
        </div>

        <pre className="mt-4 font-mono text-xs leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 p-4 rounded-md whitespace-pre-wrap">
          {SNAPSHOT_SYSTEM_INSTRUCTION}
        </pre>
      </section>

      {/* systemInstruction */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              systemInstruction — Parser Universal (Padrão NBA Volume)
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Instrução de sistema utilizada pela rota /api/parser para
              normalizar qualquer JSON bruto do 365Scores em volume puro.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              handleCopy('sysinst', PARSER_SYSTEM_INSTRUCTION)
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedId === 'sysinst' ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#15803D]" />
                Copiado
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copiar systemInstruction
              </>
            )}
          </button>
        </div>

        <pre className="mt-4 font-mono text-xs leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 p-4 rounded-md whitespace-pre-wrap">
          {PARSER_SYSTEM_INSTRUCTION}
        </pre>
      </section>
    </div>
  );
}
