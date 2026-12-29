import React, { useEffect, useState } from 'react';
import { X, Copy, Check, Globe, Lock, Share2, Users, UserMinus, Link2, Crown } from 'lucide-react';
import { sound } from '../../utils/sound';
import { api, WorkspaceMember } from '../../services/api';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspaceId: string;
  workspaceTitle: string;
  isPublic?: boolean;
  shareToken?: string;
  inviteToken?: string;
  /** false when the current user is a collaborator (not the owner) */
  isOwner?: boolean;
  /** true when the board lives in the cloud (can be shared for collaboration) */
  canCollaborate?: boolean;
  currentUserId?: string;
  onTogglePublic?: (isPublic: boolean) => void;
  onCollaborationChanged?: () => void;
  theme: 'dark' | 'light';
}

export const ShareModal: React.FC<ShareModalProps> = ({
  isOpen,
  onClose,
  workspaceId,
  workspaceTitle,
  isPublic = false,
  shareToken,
  inviteToken,
  isOwner = true,
  canCollaborate = false,
  currentUserId,
  onTogglePublic,
  onCollaborationChanged,
  theme,
}) => {
  const [copied, setCopied] = useState<'view' | 'invite' | null>(null);
  const [invite, setInvite] = useState<string | undefined>(inviteToken);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setInvite(inviteToken), [inviteToken, workspaceId]);

  useEffect(() => {
    if (!isOpen || !canCollaborate) return;
    api.workspaces
      .members(workspaceId)
      .then((r) => setMembers(r.members))
      .catch(() => setMembers([]));
  }, [isOpen, canCollaborate, workspaceId]);

  if (!isOpen) return null;

  const dark = theme === 'dark';
  const shareIdentifier = shareToken || workspaceId;
  const viewUrl = `${window.location.origin}/share/${shareIdentifier}`;
  const inviteUrl = invite ? `${window.location.origin}/invite/${invite}` : '';

  const copy = (text: string, kind: 'view' | 'invite') => {
    navigator.clipboard.writeText(text);
    setCopied(kind);
    sound.playClick();
    setTimeout(() => setCopied(null), 2000);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e: any) {
      setError(e?.message || 'Não foi possível concluir a ação');
    } finally {
      setBusy(false);
    }
  };

  const enableInvite = () =>
    run(async () => {
      const r = await api.workspaces.createInvite(workspaceId);
      setInvite(r.inviteToken);
      onCollaborationChanged?.();
    });

  const disableInvite = () =>
    run(async () => {
      await api.workspaces.revokeInvite(workspaceId);
      setInvite(undefined);
      onCollaborationChanged?.();
    });

  const removeMember = (id: string) =>
    run(async () => {
      await api.workspaces.removeMember(workspaceId, id);
      setMembers((m) => m.filter((x) => x.id !== id));
      onCollaborationChanged?.();
    });

  const panel = dark ? 'bg-[#0c0d12] border-[#262833]' : 'bg-neutral-50 border-neutral-200';
  const input = dark ? 'bg-[#0c0d12] border-[#262833] text-cyan-300' : 'bg-neutral-50 border-neutral-200 text-cyan-700';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-fade-in">
      <div
        className={`relative w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border shadow-2xl p-6 transition-all ${
          dark ? 'bg-[#15161b] border-[#262833] text-neutral-100 shadow-cyan-500/5' : 'bg-white border-neutral-200 text-neutral-800 shadow-neutral-900/10'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            sound.playClick();
            onClose();
          }}
          className={`absolute top-4 right-4 p-1.5 rounded-lg transition-colors ${
            dark ? 'text-neutral-400 hover:text-white hover:bg-white/10' : 'text-neutral-500 hover:text-black hover:bg-neutral-100'
          }`}
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <Share2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold">Compartilhar Quadro</h3>
            <p className="text-xs text-neutral-400 truncate max-w-[260px]">{workspaceTitle}</p>
          </div>
        </div>

        {/* Collaboration: edit together */}
        {canCollaborate && (
          <div className={`p-3.5 rounded-xl border mb-4 ${panel}`}>
            <div className="flex items-center gap-2.5 mb-2">
              <Users className="w-4 h-4 text-cyan-400" />
              <div>
                <div className="text-xs font-semibold">Editar em conjunto</div>
                <div className="text-[11px] text-neutral-400">
                  Quem aceitar o convite vê este quadro na própria conta e edita junto com você.
                </div>
              </div>
            </div>

            {isOwner ? (
              invite ? (
                <>
                  <div className="flex items-center gap-2 mt-3">
                    <input type="text" readOnly value={inviteUrl} className={`flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-xl border outline-none select-all ${input}`} />
                    <button
                      type="button"
                      onClick={() => copy(inviteUrl, 'invite')}
                      className="py-2 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      {copied === 'invite' ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                      <span>{copied === 'invite' ? 'Copiado!' : 'Copiar'}</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={disableInvite}
                    className="mt-2 text-[11px] text-rose-300 hover:text-rose-200 disabled:opacity-50"
                  >
                    Desativar link de convite (quem já entrou continua com acesso)
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={enableInvite}
                  className="mt-3 w-full py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Link2 className="w-4 h-4" /> Gerar link de convite para edição
                </button>
              )
            ) : (
              <div className="mt-2 text-[11px] text-neutral-400">Apenas o dono gerencia convites e colaboradores.</div>
            )}

            {members.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {members.map((m) => (
                  <li key={m.id} className="flex items-center gap-2 text-xs">
                    {m.avatar ? (
                      <img src={m.avatar} alt="" className="w-6 h-6 rounded-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="w-6 h-6 rounded-full bg-cyan-600/30 text-cyan-300 flex items-center justify-center text-[10px] font-bold">
                        {m.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <span className="flex-1 truncate">
                      {m.name}
                      {m.id === currentUserId ? ' (você)' : ''}
                    </span>
                    {m.role === 'owner' ? (
                      <span className="flex items-center gap-1 text-[10px] text-amber-300">
                        <Crown className="w-3 h-3" /> Dono
                      </span>
                    ) : (
                      <>
                        <span className="text-[10px] text-neutral-400">Editor</span>
                        {isOwner && (
                          <button type="button" disabled={busy} onClick={() => removeMember(m.id)} title="Remover colaborador" className="p-1 rounded text-rose-300 hover:bg-rose-500/20">
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {error && <div className="mt-2 text-[11px] text-rose-300">{error}</div>}
          </div>
        )}

        {/* Public read-only link */}
        <div className={`p-3.5 rounded-xl border flex items-center justify-between mb-4 ${panel}`}>
          <div className="flex items-center gap-2.5">
            {isPublic ? <Globe className="w-4 h-4 text-emerald-400" /> : <Lock className="w-4 h-4 text-amber-400" />}
            <div>
              <div className="text-xs font-semibold">{isPublic ? 'Link Público Ativo' : 'Visualização Pública Desativada'}</div>
              <div className="text-[11px] text-neutral-400">
                {isPublic ? 'Qualquer pessoa com o link pode apenas visualizar' : 'Ninguém sem convite consegue ver este quadro'}
              </div>
            </div>
          </div>

          {onTogglePublic && (
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onTogglePublic(!isPublic);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                isPublic
                  ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 border border-rose-500/30'
                  : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 border border-emerald-500/30'
              }`}
            >
              {isPublic ? 'Desativar' : 'Tornar Público'}
            </button>
          )}
        </div>

        {isPublic && (
          <div>
            <label className="block text-[11px] font-mono text-neutral-400 uppercase tracking-wider mb-1.5">Link Somente Leitura</label>
            <div className="flex items-center gap-2">
              <input type="text" readOnly value={viewUrl} className={`flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-xl border outline-none select-all ${input}`} />
              <button
                type="button"
                onClick={() => copy(viewUrl, 'view')}
                className="py-2 px-3 rounded-xl bg-neutral-700 hover:bg-neutral-600 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                {copied === 'view' ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                <span>{copied === 'view' ? 'Copiado!' : 'Copiar'}</span>
              </button>
            </div>
          </div>
        )}

        <p className="text-[11px] text-neutral-400 mt-4 text-center">
          Colaboradores editam em tempo quase real (atualização a cada poucos segundos). O link público é somente leitura.
        </p>
      </div>
    </div>
  );
};
