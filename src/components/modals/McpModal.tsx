import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Check,
  Copy,
  ChevronDown,
  ChevronRight,
  Loader2,
  Trash2,
  KeyRound,
} from 'lucide-react';
import { api } from '../../services/api';
import { sound } from '../../utils/sound';

interface McpModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: 'dark' | 'light';
  userEmail?: string;
}

interface ApiTokenItem {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

function formatDatePt(iso: string) {
  try {
    const d = new Date(iso);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${day}/${month}, ${hh}:${mm}`;
  } catch {
    return '';
  }
}

export const McpModal: React.FC<McpModalProps> = ({ isOpen, onClose, theme }) => {
  const isLoggedIn = typeof window !== 'undefined' && !!localStorage.getItem('pampo_auth_token');
  const [tokens, setTokens] = useState<ApiTokenItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [tokenName, setTokenName] = useState('');
  const [newlyCreatedToken, setNewlyCreatedToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(true);

  const mcpUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://pampoboard.pampo.tech/mcp';
    const origin = window.location.origin;
    if (origin.includes('localhost') || origin.includes('127.0.0.1')) {
      return `${origin}/mcp`;
    }
    return 'https://pampoboard.pampo.tech/mcp';
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (!isLoggedIn) {
      setTokens([]);
      return;
    }
    setLoading(true);
    api.tokens
      .list()
      .then((res) => setTokens(res.tokens || []))
      .catch((err) => setError(err instanceof Error ? err.message : 'Erro ao carregar tokens'))
      .finally(() => setLoading(false));
  }, [isOpen, isLoggedIn]);

  if (!isOpen) return null;

  const isDark = theme === 'dark';

  const activeTokenForConfig = newlyCreatedToken || 'SEU_TOKEN_PB_AQUI';
  const mcpConfigJson = JSON.stringify(
    {
      mcpServers: {
        pampoboard: {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${activeTokenForConfig}`,
          },
        },
      },
    },
    null,
    2
  );

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      sound.playConnect();
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = tokenName.trim();
    if (!clean || creating) return;
    setCreating(true);
    setError(null);
    try {
      const res = await api.tokens.create(clean);
      setNewlyCreatedToken(res.token);
      setTokens((prev) => [res.tokenInfo, ...prev]);
      setTokenName('');
      sound.playConnect();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao gerar token');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    if (revokingId) return;
    setRevokingId(id);
    setError(null);
    try {
      await api.tokens.revoke(id);
      setTokens((prev) => prev.filter((t) => t.id !== id));
      sound.playClick();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao revogar token');
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`relative w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-2xl border shadow-2xl p-6 space-y-5 ${
          isDark
            ? 'bg-[#14151c] border-white/10 text-neutral-100'
            : 'bg-white border-neutral-200 text-neutral-900'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold tracking-tight m-0">MCP / Tokens de API</h2>
            <p className="text-xs text-neutral-400 m-0 mt-0.5">
              Conecte o PampoBoard ao Claude, Cursor, Antigravity ou qualquer cliente MCP
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors flex items-center gap-1 ${
              isDark
                ? 'text-neutral-400 hover:text-white hover:bg-white/10'
                : 'text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100'
            }`}
          >
            <span>Fechar</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Endpoint Box */}
        <div
          className={`p-4 rounded-xl border ${
            isDark ? 'bg-white/[0.03] border-white/10' : 'bg-neutral-50 border-neutral-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
              Endpoint MCP (Streamable HTTP)
            </span>
            <button
              type="button"
              onClick={() => handleCopy('url', mcpUrl)}
              className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 underline underline-offset-2 transition-colors"
            >
              {copiedId === 'url' ? 'URL copiada!' : 'Copiar URL'}
            </button>
          </div>
          <code className="text-xs sm:text-sm font-mono text-cyan-300 break-all">{mcpUrl}</code>
        </div>

        {/* Newly Created Token Banner */}
        {newlyCreatedToken && (
          <div
            className={`p-4 rounded-xl border space-y-3 ${
              isDark
                ? 'bg-emerald-950/30 border-emerald-500/40'
                : 'bg-emerald-50 border-emerald-300'
            }`}
          >
            <div className="text-xs font-bold text-emerald-400">
              Token criado — copie agora (não será exibido novamente)
            </div>
            <input
              type="text"
              readOnly
              value={newlyCreatedToken}
              onFocus={(e) => e.currentTarget.select()}
              className={`w-full px-3 py-2 rounded-lg text-xs font-mono border outline-none ${
                isDark
                  ? 'bg-[#0b0c10] border-white/10 text-emerald-200'
                  : 'bg-white border-emerald-200 text-neutral-900'
              }`}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy('token', newlyCreatedToken)}
                className="px-3.5 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors flex items-center gap-1.5"
              >
                {copiedId === 'token' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'token' ? 'Token copiado!' : 'Copiar token'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopy('json-banner', mcpConfigJson)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
                  isDark
                    ? 'border-white/20 hover:bg-white/10 text-neutral-100'
                    : 'border-neutral-300 hover:bg-neutral-100 text-neutral-800'
                }`}
              >
                {copiedId === 'json-banner' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'json-banner' ? 'Config copiada!' : 'Copiar config JSON MCP'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* Create New Token */}
        {isLoggedIn ? (
          <div className="space-y-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
              Novo Token Pessoal
            </label>
            <form onSubmit={handleGenerate} className="flex items-center gap-2">
              <input
                type="text"
                value={tokenName}
                onChange={(e) => setTokenName(e.target.value)}
                placeholder="Ex: Claude Desktop, Cursor, Antigravity"
                maxLength={80}
                className={`flex-1 px-3.5 py-2.5 rounded-xl text-xs border outline-none transition-colors ${
                  isDark
                    ? 'bg-[#0b0c10] border-white/10 focus:border-cyan-500/50 text-white placeholder:text-neutral-500'
                    : 'bg-neutral-50 border-neutral-200 focus:border-cyan-500 text-neutral-900 placeholder:text-neutral-400'
                }`}
              />
              <button
                type="submit"
                disabled={!tokenName.trim() || creating}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-black transition-colors shrink-0 flex items-center gap-1.5"
              >
                {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Gerar token</span>
              </button>
            </form>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-300 flex items-center gap-2">
            <KeyRound className="w-4 h-4 shrink-0" />
            <span>Faça login na sua conta PampoBoard para gerar tokens pessoais de API.</span>
          </div>
        )}

        {/* Active Tokens List */}
        {isLoggedIn && (
          <div className="space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
              Tokens Ativos ({tokens.length})
            </div>

            {loading ? (
              <div className="py-4 text-center text-xs text-neutral-400 flex items-center justify-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Carregando tokens...</span>
              </div>
            ) : tokens.length === 0 ? (
              <div
                className={`p-3.5 rounded-xl border text-xs text-neutral-400 ${
                  isDark ? 'bg-white/[0.02] border-white/10' : 'bg-neutral-50 border-neutral-200'
                }`}
              >
                Nenhum token criado ainda. Gere seu primeiro token acima para conectar um agente de IA.
              </div>
            ) : (
              <div className="space-y-2">
                {tokens.map((t) => (
                  <div
                    key={t.id}
                    className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border ${
                      isDark ? 'bg-white/[0.03] border-white/10' : 'bg-neutral-50 border-neutral-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{t.name}</div>
                      <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
                        {t.prefix}... • Criado em {formatDatePt(t.createdAt)}
                        {t.lastUsedAt ? ` • Usado em ${formatDatePt(t.lastUsedAt)}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevoke(t.id)}
                      disabled={revokingId === t.id}
                      className="text-xs font-semibold text-rose-400 hover:text-rose-300 underline underline-offset-2 shrink-0 flex items-center gap-1 disabled:opacity-40"
                    >
                      {revokingId === t.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Trash2 className="w-3 h-3" />
                      )}
                      <span>Revogar</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Step-by-step Guide */}
        <div
          className={`rounded-xl border overflow-hidden ${
            isDark ? 'bg-white/[0.02] border-white/10' : 'bg-neutral-50 border-neutral-200'
          }`}
        >
          <button
            type="button"
            onClick={() => setGuideOpen((v) => !v)}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-left hover:bg-white/5 transition-colors"
          >
            <span className="flex items-center gap-1.5">
              {guideOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              <span>Como usar (passo a passo)</span>
            </span>
          </button>

          {guideOpen && (
            <div className="px-4 pb-4 space-y-3 text-xs text-neutral-400">
              <ol className="list-decimal list-inside space-y-1 m-0 leading-relaxed">
                <li>
                  Dê um nome acima (ex.: <strong className="text-neutral-200">Claude Desktop</strong>,{' '}
                  <strong className="text-neutral-200">Cursor</strong> ou{' '}
                  <strong className="text-neutral-200">Antigravity</strong>) e clique em{' '}
                  <strong className="text-neutral-200">Gerar token</strong>.
                </li>
                <li>
                  Copie o token gerado (ou clique em <strong className="text-neutral-200">Copiar config JSON MCP</strong>).
                </li>
                <li>Cole a configuração abaixo no arquivo de servidores MCP do seu cliente:</li>
              </ol>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => handleCopy('json-guide', mcpConfigJson)}
                  className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/10 hover:bg-white/15 text-neutral-200 transition-colors flex items-center gap-1"
                >
                  {copiedId === 'json-guide' ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span className="text-emerald-300">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
                <pre
                  className={`p-3.5 pr-24 rounded-xl text-[11px] font-mono overflow-x-auto border m-0 leading-relaxed ${
                    isDark
                      ? 'bg-[#0b0c10] border-white/10 text-cyan-200'
                      : 'bg-neutral-900 border-neutral-800 text-cyan-200'
                  }`}
                >
                  {mcpConfigJson}
                </pre>
              </div>

              <p className="text-[11px] text-neutral-400 m-0">
                Depois de reiniciar/recarregar o cliente MCP, você já pode pedir à IA para criar quadros, organizar
                zonas, adicionar notas/checklists/tabelas, conectar cards e atualizar tudo em tempo real.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
