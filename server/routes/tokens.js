import express from 'express';
import crypto from 'crypto';
import { ApiToken } from '../models/ApiToken.js';
import { requireAuth, hashApiToken } from '../middleware/auth.js';

const router = express.Router();
router.use(requireAuth);

// List all active API tokens for the current user
router.get('/', async (req, res) => {
  try {
    const tokens = await ApiToken.find({ userId: req.user._id }).sort({ createdAt: -1 });
    res.json({
      tokens: tokens.map((t) => ({
        id: t._id.toString(),
        name: t.name,
        prefix: t.prefix,
        createdAt: t.createdAt,
        lastUsedAt: t.lastUsedAt,
      })),
    });
  } catch (err) {
    console.error('Erro ao listar tokens:', err);
    res.status(500).json({ error: 'Erro ao listar tokens de API' });
  }
});

// Create a new Personal API Token (pb_...)
router.post('/', async (req, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      return res.status(400).json({ error: 'Informe um nome para o token (ex: Antigravity, Cursor)' });
    }
    if (name.length > 80) {
      return res.status(400).json({ error: 'O nome do token deve ter no máximo 80 caracteres' });
    }

    const rawToken = `pb_${crypto.randomBytes(24).toString('base64url')}`;
    const prefix = rawToken.slice(0, 14);
    const tokenHash = hashApiToken(rawToken);

    const doc = await ApiToken.create({
      userId: req.user._id,
      name,
      prefix,
      tokenHash,
    });

    res.status(201).json({
      token: rawToken,
      tokenInfo: {
        id: doc._id.toString(),
        name: doc.name,
        prefix: doc.prefix,
        createdAt: doc.createdAt,
        lastUsedAt: doc.lastUsedAt,
      },
    });
  } catch (err) {
    console.error('Erro ao criar token:', err);
    res.status(500).json({ error: 'Erro ao gerar token de API' });
  }
});

// Revoke (delete) a Personal API Token
router.delete('/:id', async (req, res) => {
  try {
    const result = await ApiToken.deleteOne({
      _id: req.params.id,
      userId: req.user._id,
    });
    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Token não encontrado' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Erro ao revogar token:', err);
    res.status(500).json({ error: 'Erro ao revogar token' });
  }
});

export default router;
