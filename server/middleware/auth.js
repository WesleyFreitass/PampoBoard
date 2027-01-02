import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';
import { ApiToken } from '../models/ApiToken.js';

const JWT_SECRET = process.env.JWT_SECRET || 'pampoboard_secret_dev_key_2026';

export function hashApiToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function authenticateBearerToken(token) {
  if (!token) return null;

  // Personal API Token (pb_...)
  if (token.startsWith('pb_')) {
    const tokenHash = hashApiToken(token);
    const apiToken = await ApiToken.findOne({ tokenHash });
    if (!apiToken) return null;

    const user = await User.findById(apiToken.userId).select('-password');
    if (!user) return null;

    // Update lastUsedAt without blocking the request
    ApiToken.updateOne({ _id: apiToken._id }, { $set: { lastUsedAt: new Date() } }).catch(() => {});
    return user;
  }

  // Standard JWT session token
  const decoded = jwt.verify(token, JWT_SECRET);
  const user = await User.findById(decoded.userId).select('-password');
  return user || null;
}

export const requireAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Token de autenticação não fornecido' });
    }

    const token = authHeader.split(' ')[1];
    const user = await authenticateBearerToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Token inválido, revogado ou usuário não encontrado' });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
  }
};
