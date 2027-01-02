import React, { useMemo, useState } from 'react';
import {
  X,
  Cpu,
  Copy,
  Check,
  Terminal,
  KeyRound,
  Mail,
  Eye,
  EyeOff,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import { sound } from '../../utils/sound';

interface McpModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: 'dark' | 'light';
  userEmail?: string;
}

type ClientTab = 'antigravity' | 'claude' | 'cursor';
type AuthMode = 'token' | 'credentials';

const CLIENT_INFO: Record<ClientTab, { label: string; configPath: string }> = {
  antigravity: {
    label: 'Antigravity',
    configPath: 'Configurações → MCP Servers (mcp_config.json)',
  },
  claude: {
    label: 'Claude Desktop',
    configPath: '%APPDATA%\\Claude\\claude_desktop_config.json (ou ~/Library/Application Support/Claude/)',
  },
  cursor: {
    label: 'Cursor',
    configPath: '.cursor/mcp.json (ou Settings → Tools & MCP)',
  },
};

const TOOL_GROUPS = [
  {
    title: 'Workspaces & Colaboração',
    count: 9,
    items: 'list_workspaces, create_workspace, update_workspace, delete_workspace, convites e membros',
  },
  {
    title: 'Cards, Layout & Batch',
    count: 11,
    items: 'create_card (10 tipos), create_cards_batch, update_card, checklists, tabelas, colunas, live cards e auto_layout_cards',
  },
  {
    title: 'Zonas & Conexões',
    count: 6,
    items: 'create_zone (com wrapCardIds), update_zone, delete_zones, create_connection, update_connection, delete_connections',
  },
  {
    title: 'Leitura, Busca & Resumo',
    count: 6,
    items: 'get_board, get_board_summary, search_cards (global ou local), get_card, get_shared_board, get_board_version',
  },
  {
    title: 'Auth, Saúde & Mídia',
    count: 8,
    items: 'health_check, auth_login, auth_register, auth_me, upload_image_base64, upload_image_file',
  },
];

export const McpModal: React.FC<McpModalProps> = ({ isOpen, onClose, theme, userEmail }) => {
  const sessionToken = typeof window !== 'undefined' ? localStorage.getItem('pampo_auth_token') : null;
  const [clientTab, setClientTab] = useState<ClientTab>('antigravity');
  const [authMode, setAuthMode] = useState<AuthMode>(sessionToken ? 'token' : 'credentials');
  const [showToken, setShowToken] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const apiUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://pampoboard.pampo.tech';
    const origin = window.location.origin;
    if (origin.includes('localhost') || origin.includes('127.0.0.1')) {
      return origin;
    }
    return 'https://pampoboard.pampo.tech';
  }, []);

  if (!isOpen) return null;

  const isDark = theme === 'dark';

  const installCmd = `git clone https://github.com/WesleyFreitass/PampoBoard.git
cd PampoBoard/mcp
npm install && npm run build`;

  const buildConfigJson = (maskToken: boolean) => {
    const env: Record<string, string> = {
      PAMPO_API_URL: apiUrl,
    };

    if (authMode === 'token') {
      env.PAMPO_TOKEN = sessionToken
        ? maskToken
          ? `${sessionToken.slice(0, 14)}...${sessionToken.slice(-8)}`
          : sessionToken
        : 'SEU_JWT_TOKEN_AQUI';
    } else {
      env.PAMPO_EMAIL = userEmail || 'seu-email@exemplo.com';
      env.PAMPO_PASSWORD = 'sua-senha';
    }

    return JSON.stringify(
      {
        mcpServers: {
          pampoboard: {
            command: 'node',
            args: ['/caminho/para/PampoBoard/mcp/dist/index.js'],
            env,
          },
        },
      },
      null,
      2
    );
  };

  const displayJson = buildConfigJson(!showToken);
  const copyableJson = buildConfigJson(false);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      sound.playConnect();
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`relative w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border shadow-2xl p-6 space-y-5 ${
          isDark
            ? 'bg-[#14151c] border-white/10 text-neutral-100'
            : 'bg-white border-neutral-200 text-neutral-900'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 border border-cyan-500/30 flex items-center justify-center">
              <Cpu className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold m-0">Pampo Board MCP Server</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
                  40 Tools • 3 Resources • 3 Prompts
                </span>
              </div>
              <p className="text-xs text-neutral-400 m-0 mt-0.5">
                Conecte Antigravity, Claude Desktop ou Cursor para criar e editar quadros em tempo real com IA.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition-colors"
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step 1: Clone & Build */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold">
              <Terminal className="w-3.5 h-3.5 text-emerald-400" />
              <span>1. Baixe e compile o servidor MCP</span>
            </div>
            <button
              type="button"
              onClick={() => handleCopy('install', installCmd)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
            >
              {copiedId === 'install' ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span className="text-emerald-400">Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Copiar</span>
                </>
              )}
            </button>
          </div>
          <pre
            className={`p-3 rounded-xl text-[11px] font-mono overflow-x-auto border m-0 ${
              isDark
                ? 'bg-[#0b0c10] border-white/10 text-emerald-300'
                : 'bg-neutral-900 border-neutral-800 text-emerald-300'
            }`}
          >
            {installCmd}
          </pre>
        </div>

        {/* Step 2: Client Config */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span>2. Cole a configuração no seu cliente MCP</span>
            </div>

            {/* Auth mode toggle */}
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-white/5 border border-white/10 text-[11px]">
              <button
                type="button"
                onClick={() => setAuthMode('token')}
                className={`flex items-center gap-1 px-2 py-1 rounded-md font-semibold transition-colors ${
                  authMode === 'token'
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <KeyRound className="w-3 h-3" />
                <span>Token da Sessão</span>
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('credentials')}
                className={`flex items-center gap-1 px-2 py-1 rounded-md font-semibold transition-colors ${
                  authMode === 'credentials'
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <Mail className="w-3 h-3" />
                <span>E-mail & Senha</span>
              </button>
            </div>
          </div>

          {/* Client Tabs */}
          <div className="flex items-center gap-1.5">
            {(Object.keys(CLIENT_INFO) as ClientTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setClientTab(tab)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  clientTab === tab
                    ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                    : isDark
                      ? 'bg-white/5 border-white/5 text-neutral-400 hover:text-white'
                      : 'bg-neutral-100 border-neutral-200 text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {CLIENT_INFO[tab].label}
              </button>
            ))}
          </div>

          <p className="text-[11px] text-neutral-400 m-0">
            Arquivo: <code className="text-cyan-400 font-mono">{CLIENT_INFO[clientTab].configPath}</code>
          </p>

          <div className="relative">
            <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
              {authMode === 'token' && sessionToken && (
                <button
                  type="button"
                  onClick={() => setShowToken((v) => !v)}
                  className="p-1.5 rounded-lg text-neutral-400 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
                  title={showToken ? 'Ocultar token' : 'Mostrar token'}
                >
                  {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleCopy('config', copyableJson)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-500/30 transition-colors"
              >
                {copiedId === 'config' ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span className="text-emerald-300">Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copiar JSON</span>
                  </>
                )}
              </button>
            </div>
            <pre
              className={`p-3.5 pr-28 rounded-xl text-[11px] font-mono overflow-x-auto border m-0 leading-relaxed ${
                isDark
                  ? 'bg-[#0b0c10] border-white/10 text-cyan-200'
                  : 'bg-neutral-900 border-neutral-800 text-cyan-200'
              }`}
            >
              {displayJson}
            </pre>
          </div>

          {authMode === 'token' && !sessionToken && (
            <p className="text-[11px] text-amber-400 m-0">
              Você está no modo visitante. Faça login para preencher seu token automaticamente, ou use a aba E-mail & Senha.
            </p>
          )}
        </div>

        {/* Capabilities summary */}
        <div className="space-y-2 pt-1">
          <h3 className="text-xs font-bold text-neutral-300 m-0">O que a IA consegue fazer</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {TOOL_GROUPS.map((g) => (
              <div
                key={g.title}
                className={`p-2.5 rounded-xl border ${
                  isDark ? 'bg-white/[0.03] border-white/10' : 'bg-neutral-50 border-neutral-200'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold">{g.title}</span>
                  <span className="text-[10px] font-mono text-cyan-400">{g.count} tools</span>
                </div>
                <p className="text-[11px] text-neutral-400 m-0 leading-snug">{g.items}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-white/10 text-[11px] text-neutral-400">
          <span>Sync por delta em tempo real — alterações aparecem no quadro em 1s.</span>
          <a
            href="https://github.com/WesleyFreitass/PampoBoard/tree/main/mcp"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300 font-semibold"
          >
            <span>Docs no GitHub</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </div>
  );
};
