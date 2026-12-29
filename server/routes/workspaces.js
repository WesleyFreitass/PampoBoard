import express from 'express';
import crypto from 'crypto';
import { Workspace } from '../models/Workspace.js';
import { Card } from '../models/Card.js';
import { Connection } from '../models/Connection.js';
import { Zone } from '../models/Zone.js';
import { User } from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();
router.use(requireAuth);

// List all workspaces of the user
router.get('/', async (req, res) => {
  try {
    const workspaces = await Workspace.find({
      $or: [{ userId: req.user._id }, { members: req.user._id }],
    }).sort({ createdAt: 1 });
    res.json(
      workspaces.map((w) => {
        const isOwner = w.userId.toString() === req.user._id.toString();
        return {
          id: w._id.toString(),
          title: w.title,
          description: w.description,
          color: w.color,
          icon: w.icon,
          isDefault: isOwner ? w.isDefault : false,
          isPublic: w.isPublic,
          shareToken: isOwner ? w.shareToken : undefined,
          isOwner,
          isShared: (w.members || []).length > 0,
          inviteToken: isOwner ? w.inviteToken : undefined,
          memberCount: (w.members || []).length,
          updatedAt: w.updatedAt.getTime(),
        };
      })
    );
  } catch (err) {
    console.error('Erro ao buscar workspaces:', err);
    res.status(500).json({ error: 'Erro ao listar workspaces' });
  }
});

// Create new workspace (N boards per user)
router.post('/', async (req, res) => {
  try {
    const { title, description, color, icon } = req.body;
    if (!title || !title.trim()) {
      return res.status(400).json({ error: 'O título do quadro é obrigatório' });
    }

    const newWs = new Workspace({
      userId: req.user._id,
      title: title.trim(),
      description: description || '',
      color: color || '#3b82f6',
      icon: icon || '📁',
    });

    await newWs.save();

    res.status(201).json({
      id: newWs._id.toString(),
      title: newWs.title,
      description: newWs.description,
      color: newWs.color,
      icon: newWs.icon,
      isDefault: newWs.isDefault,
      updatedAt: newWs.updatedAt.getTime(),
    });
  } catch (err) {
    console.error('Erro ao criar workspace:', err);
    res.status(500).json({ error: 'Erro ao criar workspace' });
  }
});

// Update workspace
router.put('/:id', async (req, res) => {
  try {
    const { title, description, color, icon, isPublic } = req.body;
    const ws = await Workspace.findOne({ _id: req.params.id, userId: req.user._id });
    if (!ws) {
      return res.status(404).json({ error: 'Quadro não encontrado' });
    }

    if (title) ws.title = title.trim();
    if (description !== undefined) ws.description = description;
    if (color) ws.color = color;
    if (icon) ws.icon = icon;
    if (isPublic !== undefined) {
      ws.isPublic = isPublic;
      if (isPublic && !ws.shareToken) {
        ws.shareToken = crypto.randomBytes(16).toString('hex');
      }
    }

    await ws.save();

    res.json({
      id: ws._id.toString(),
      title: ws.title,
      description: ws.description,
      color: ws.color,
      icon: ws.icon,
      isPublic: ws.isPublic,
      shareToken: ws.shareToken,
      updatedAt: ws.updatedAt.getTime(),
    });
  } catch (err) {
    console.error('Erro ao atualizar workspace:', err);
    res.status(500).json({ error: 'Erro ao atualizar workspace' });
  }
});

// Delete workspace & cascade delete all board contents
router.delete('/:id', async (req, res) => {
  try {
    const ws = await Workspace.findOne({ _id: req.params.id, userId: req.user._id });
    if (!ws) {
      return res.status(404).json({ error: 'Quadro não encontrado' });
    }

    const wsIdStr = ws._id.toString();

    // Cascade delete
    await Promise.all([
      Workspace.deleteOne({ _id: ws._id }),
      Card.deleteMany({ workspaceId: wsIdStr }),
      Connection.deleteMany({ workspaceId: wsIdStr }),
      Zone.deleteMany({ workspaceId: wsIdStr }),
    ]);

    res.json({ message: 'Quadro excluído com sucesso' });
  } catch (err) {
    console.error('Erro ao excluir workspace:', err);
    res.status(500).json({ error: 'Erro ao excluir workspace' });
  }
});

// ---------------------------------------------------------------------------
// Collaboration: invite link (edit permission) + members
// ---------------------------------------------------------------------------

const summarize = (w, userId) => ({
  id: w._id.toString(),
  title: w.title,
  description: w.description,
  color: w.color,
  icon: w.icon,
  isDefault: false,
  isPublic: w.isPublic,
  isOwner: w.userId.toString() === userId.toString(),
  isShared: (w.members || []).length > 0,
  memberCount: (w.members || []).length,
  updatedAt: w.updatedAt.getTime(),
});

// Join a board through an invite link
router.post('/join', async (req, res) => {
  try {
    const { token } = req.body;
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'Convite inválido' });
    }
    const ws = await Workspace.findOne({ inviteToken: token });
    if (!ws) {
      return res.status(404).json({ error: 'Este convite não existe mais ou foi desativado' });
    }
    if (ws.userId.toString() !== req.user._id.toString()) {
      await Workspace.updateOne({ _id: ws._id }, { $addToSet: { members: req.user._id } });
    }
    const fresh = await Workspace.findById(ws._id);
    res.json(summarize(fresh, req.user._id));
  } catch (err) {
    console.error('Erro ao entrar no quadro compartilhado:', err);
    res.status(500).json({ error: 'Erro ao aceitar convite' });
  }
});

// Enable (or fetch) the invite link - owner only
router.post('/:id/invite', async (req, res) => {
  try {
    const ws = await Workspace.findOne({ _id: req.params.id, userId: req.user._id });
    if (!ws) return res.status(404).json({ error: 'Quadro não encontrado' });
    if (!ws.inviteToken) {
      ws.inviteToken = crypto.randomBytes(18).toString('hex');
      await ws.save();
    }
    res.json({ inviteToken: ws.inviteToken });
  } catch (err) {
    console.error('Erro ao gerar convite:', err);
    res.status(500).json({ error: 'Erro ao gerar convite' });
  }
});

// Disable the invite link - owner only (existing members keep access)
router.delete('/:id/invite', async (req, res) => {
  try {
    const ws = await Workspace.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { $unset: { inviteToken: 1 } }
    );
    if (!ws) return res.status(404).json({ error: 'Quadro não encontrado' });
    res.json({ success: true });
  } catch (err) {
    console.error('Erro ao desativar convite:', err);
    res.status(500).json({ error: 'Erro ao desativar convite' });
  }
});

// List owner + collaborators (visible to owner and members)
router.get('/:id/members', async (req, res) => {
  try {
    const ws = await Workspace.findOne({
      _id: req.params.id,
      $or: [{ userId: req.user._id }, { members: req.user._id }],
    });
    if (!ws) return res.status(404).json({ error: 'Quadro não encontrado' });

    const users = await User.find({ _id: { $in: [ws.userId, ...(ws.members || [])] } }).select('name avatar email');
    const byId = new Map(users.map((u) => [u._id.toString(), u]));
    const fmt = (id, role) => {
      const u = byId.get(id.toString());
      return { id: id.toString(), name: u?.name || 'Usuário', avatar: u?.avatar || '', email: u?.email || '', role };
    };
    res.json({
      members: [fmt(ws.userId, 'owner'), ...(ws.members || []).map((m) => fmt(m, 'editor'))],
    });
  } catch (err) {
    console.error('Erro ao listar membros:', err);
    res.status(500).json({ error: 'Erro ao listar membros' });
  }
});

// Remove a collaborator (owner) or leave the board (member removing themself with id "me")
router.delete('/:id/members/:userId', async (req, res) => {
  try {
    const ws = await Workspace.findById(req.params.id);
    if (!ws) return res.status(404).json({ error: 'Quadro não encontrado' });
    const me = req.user._id.toString();
    const targetId = req.params.userId === 'me' ? me : req.params.userId;
    const isOwner = ws.userId.toString() === me;
    if (!isOwner && targetId !== me) {
      return res.status(403).json({ error: 'Apenas o dono pode remover colaboradores' });
    }
    if (targetId === ws.userId.toString()) {
      return res.status(400).json({ error: 'O dono não pode ser removido' });
    }
    await Workspace.updateOne({ _id: ws._id }, { $pull: { members: targetId } });
    res.json({ success: true });
  } catch (err) {
    console.error('Erro ao remover membro:', err);
    res.status(500).json({ error: 'Erro ao remover colaborador' });
  }
});

export default router;
