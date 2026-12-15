'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  FileCode2,
  Play,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { IntegrityGateReport } from '@/lib/365scores/sanitizer';
import { SAMPLE_365_RAW_GAME } from '@/lib/prompts/templates';
import { getApiAuthHeaders } from '@/lib/api-client-auth';

interface UniversalParserViewProps {
  initialRawJson?: string;
}

interface ParserAudit {
  model: string;
  format?: 'nba_volume' | 'snapshot_ptbr';
  latencyMs: number;
  percentageKeysFound: string[];
  cleanVolumeOnly: boolean;
}

export default function UniversalParserView({
  initialRawJson,
}: UniversalParserViewProps) {
  const [rawInput, setRawInput] = useState<string>(
    initialRawJson || JSON.stringify(SAMPLE_365_RAW_GAME, null, 2)
  );
  const [format, setFormat] = useState<'snapshot_ptbr' | 'nba_volume'>(
    'snapshot_ptbr'
  );
  const [parsedOutput, setParsedOutput] = useState<Record<string, unknown> | null>(
    null
  );
  const [integrityGate, setIntegrityGate] =
    useState<IntegrityGateReport | null>(null);
  const [audit, setAudit] = useState<ParserAudit | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleRunParser = async () => {
    setError(null);
    setIsRunning(true);

    try {
      const res = await fetch('/api/parser', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getApiAuthHeaders(),
        },
        body: JSON.stringify({ rawJson: rawInput, format }),
      });

      const data = (await res.json()) as {
        parsed?: Record<string, unknown>;
        integrityGate?: IntegrityGateReport | null;
        audit?: ParserAudit;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      setParsedOutput(data.parsed ?? null);
      setIntegrityGate(data.integrityGate ?? null);
      setAudit(data.audit ?? null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao executar o Parser IA.'
      );
    } finally {
      setIsRunning(false);
    }
  };

  const handleCopyOutput = async () => {
    if (!parsedOutput) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(parsedOutput, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  const integrityWarning =
    parsedOutput && typeof parsedOutput.integrity_warning === 'boolean'
      ? parsedOutput.integrity_warning
      : null;

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Parser Universal de Basquete (systemInstruction)
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Envia o JSON bruto de qualquer liga (/web/games/ ou /web/game/)
              para o modelo Gemini converter para o Formato Snapshot PT-BR ou
              Padrão NBA Volume.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setFormat('snapshot_ptbr')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  format === 'snapshot_ptbr'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Snapshot PT-BR
              </button>
              <button
                type="button"
                onClick={() => setFormat('nba_volume')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  format === 'nba_volume'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Padrão NBA (Volume)
              </button>
            </div>
            <button
              type="button"
              onClick={() =>
                setRawInput(JSON.stringify(SAMPLE_365_RAW_GAME, null, 2))
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              Carregar Exemplo EuroLeague
            </button>
            <button
              type="button"
              onClick={() => {
                setRawInput('');
                setParsedOutput(null);
                setIntegrityGate(null);
                setAudit(null);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Limpar
            </button>
            <button
              type="button"
              onClick={handleRunParser}
              disabled={isRunning || !rawInput.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#EA580C] rounded-md hover:bg-[#C2410C] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {isRunning ? 'Normalizando via IA...' : 'Executar Parser IA'}
            </button>
          </div>
        </div>

        {error ? (
          <div className="mt-4 p-3.5 bg-red-50 border border-red-200 rounded-md flex items-start gap-2.5 text-xs text-[#B91C1C]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        ) : null}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Input Raw JSON */}
        <section className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">
              Entrada: JSON Bruto 365Scores
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {rawInput.length.toLocaleString('pt-BR')} caracteres
            </span>
          </div>
          <textarea
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            spellCheck={false}
            placeholder="Cole aqui o JSON bruto retornado por /web/game/ ou /web/games/..."
            className="mt-4 w-full h-[540px] p-4 bg-[#0F172A] text-slate-100 font-mono text-xs leading-relaxed rounded-md border border-slate-800 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
          />
        </section>

        {/* Output Normalized JSON */}
        <section className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="text-sm font-semibold text-slate-900">
                {format === 'snapshot_ptbr'
                  ? 'Saída: Snapshot PT-BR (S2 Único)'
                  : 'Saída: Padrão Universal NBA'}
              </h3>
              {audit ? (
                <div className="flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                  <span>{audit.latencyMs}ms</span>
                  {audit.format !== 'snapshot_ptbr' ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          audit.cleanVolumeOnly
                            ? 'text-[#15803D] font-sans font-medium'
                            : 'text-[#B91C1C] font-sans font-medium'
                        }
                      >
                        {audit.cleanVolumeOnly
                          ? 'Sem percentuais'
                          : 'Percentual detectado'}
                      </span>
                    </>
                  ) : null}
                </div>
              ) : null}
              {integrityGate ? (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-medium ${
                    integrityGate.status === 'ENTRADA_BLOQUEADA'
                      ? 'text-[#B91C1C]'
                      : integrityGate.status === 'UNVERIFIABLE'
                        ? 'text-[#B45309]'
                        : 'text-[#15803D]'
                  }`}
                >
                  {integrityGate.status === 'ENTRADA_BLOQUEADA' ? (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5" />
                      BOXSCORE_SCORE_MISMATCH
                    </>
                  ) : integrityGate.status === 'UNVERIFIABLE' ? (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Boxscore parcial
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Gate: PASS
                    </>
                  )}
                </span>
              ) : integrityWarning !== null ? (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-medium ${
                    integrityWarning ? 'text-[#B91C1C]' : 'text-[#15803D]'
                  }`}
                >
                  {integrityWarning ? (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5" />
                      integrity_warning: true
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      integrity_warning: false
                    </>
                  )}
                </span>
              ) : null}
            </div>

            <button
              type="button"
              onClick={handleCopyOutput}
              disabled={!parsedOutput}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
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
          </div>

          {parsedOutput ? (
            <pre className="mt-4 h-[540px] overflow-auto p-4 bg-[#0F172A] text-slate-100 font-mono text-xs leading-relaxed rounded-md">
              {JSON.stringify(parsedOutput, null, 2)}
            </pre>
          ) : (
            <div className="mt-4 h-[540px] flex items-center justify-center bg-slate-50 border border-dashed border-slate-200 rounded-md p-8 text-center">
              <div className="max-w-sm">
                <p className="text-sm font-medium text-slate-700">
                  Aguardando execução do Parser
                </p>
                <p className="mt-1.5 text-xs text-slate-500">
                  Clique em &ldquo;Executar Parser IA&rdquo; para validar e
                  padronizar o payload com a systemInstruction universal.
                </p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
