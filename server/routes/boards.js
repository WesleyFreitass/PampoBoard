import express from 'express';
import mongoose from 'mongoose';
import { Workspace } from '../models/Workspace.js';
import { Card } from '../models/Card.js';
import { Connection } from '../models/Connection.js';
import { Zone } from '../models/Zone.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();
router.use(requireAuth);

/**
 * Resolve which documents a user may touch for a workspace id.
 * - Real workspace: owner or member (collaborator) -> scoped by workspaceId only
 * - Unknown id (legacy/offline ids like "ws-123"): scoped to the user's own docs
 * - Real workspace the user does not belong to: null (forbidden)
 */
async function resolveScope(workspaceId, user) {
  if (mongoose.isValidObjectId(workspaceId)) {
    const ws = await Workspace.findById(workspaceId);
    if (ws) {
      const uid = user._id.toString();
      const isOwner = ws.userId.toString() === uid;
      const isMember = (ws.members || []).some((m) => m.toString() === uid);
      if (!isOwner && !isMember) return null;
      return { base: { workspaceId }, hasMembers: (ws.members || []).length > 0, ws };
    }
  }
  return { base: { workspaceId, userId: user._id }, hasMembers: false, ws: null };
}

const mapCard = (c) => ({
  id: c.cardId,
  type: c.type,
  title: c.title,
  x: c.x,
  y: c.y,
  width: c.width,
  height: c.height,
  color: c.color,
  zIndex: c.zIndex,
  status: c.status,
  zoneId: c.zoneId,
  rootBoardId: c.workspaceId,
  parentBoardId: c.parentBoardId,
  noteData: c.noteData,
  liveData: c.liveData,
  mediaData: c.mediaData,
  linkData: c.linkData,
  tableData: c.tableData,
  columnData: c.columnData,
  boardData: c.boardData,
  stickyData: c.stickyData,
  textData: c.textData,
  checklistData: c.checklistData,
});

// Lightweight version check for 1s polling (avoids downloading full board when unchanged)
router.get('/:workspaceId/version', async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const scope = await resolveScope(workspaceId, req.user);
    if (!scope) return res.status(403).json({ error: 'Sem acesso a este quadro' });
    res.json({ version: scope.ws?.syncVersion ?? 0 });
  } catch (err) {
    console.error('Erro ao consultar versão do quadro:', err);
    res.status(500).json({ error: 'Erro ao consultar versão' });
  }
});

// Get all board data for a workspace
router.get('/:workspaceId', async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const scope = await resolveScope(workspaceId, req.user);
    if (!scope) return res.status(403).json({ error: 'Sem acesso a este quadro' });

    const [cards, connections, zones] = await Promise.all([
      Card.find(scope.base),
      Connection.find(scope.base),
      Zone.find(scope.base),
    ]);

    res.json({
      version: scope.ws?.syncVersion ?? 0,
      cards: cards.map(mapCard),
      connections: connections.map((conn) => ({
        id: conn.connId,
        fromCardId: conn.fromCardId,
        fromPort: conn.fromPort,
        ...(conn.fromItemId ? { fromItemId: conn.fromItemId } : {}),
        toCardId: conn.toCardId,
        toPort: conn.toPort,
        ...(conn.toItemId ? { toItemId: conn.toItemId } : {}),
        rootBoardId: conn.workspaceId,
        parentBoardId: conn.parentBoardId,
        label: conn.label,
        style: conn.style,
        color: conn.color,
      })),
      zones: zones.map((z) => ({
        id: z.zoneId,
        title: z.title,
        description: z.description,
        x: z.x,
        y: z.y,
        width: z.width,
        height: z.height,
        color: z.color,
        rootBoardId: z.workspaceId,
        parentBoardId: z.parentBoardId,
      })),
    });
  } catch (err) {
    console.error('Erro ao buscar dados do quadro:', err);
    res.status(500).json({ error: 'Erro ao carregar dados do quadro' });
  }
});

/**
 * Cloud sync.
 * Delta protocol: body = { cards, connections, zones, deleted: { cards, connections, zones } }
 *   -> only the sent items are upserted and only the listed ids are deleted, so edits from
 *      different collaborators never overwrite each other.
 * Legacy protocol (no `deleted`): full replace, allowed only while the board has no collaborators.
 */
router.post('/:workspaceId/sync', async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { cards = [], connections = [], zones = [], deleted } = req.body;

    const scope = await resolveScope(workspaceId, req.user);
    if (!scope) return res.status(403).json({ error: 'Sem acesso a este quadro' });

    const { base } = scope;
    const insertOwner = base.userId ? {} : { $setOnInsert: { userId: req.user._id } };

    // 1. Deletions
    if (deleted) {
      const ops = [];
      if (deleted.cards?.length) ops.push(Card.deleteMany({ ...base, cardId: { $in: deleted.cards } }));
      if (deleted.connections?.length) ops.push(Connection.deleteMany({ ...base, connId: { $in: deleted.connections } }));
      if (deleted.zones?.length) ops.push(Zone.deleteMany({ ...base, zoneId: { $in: deleted.zones } }));
      await Promise.all(ops);
    } else if (!scope.hasMembers) {
      await Promise.all([
        Card.deleteMany({ ...base, cardId: { $nin: cards.map((c) => c.id) } }),
        Connection.deleteMany({ ...base, connId: { $nin: connections.map((c) => c.id) } }),
        Zone.deleteMany({ ...base, zoneId: { $nin: zones.map((z) => z.id) } }),
      ]);
    }

    // 2. Upserts
    const cardOps = cards.map((c) => ({
      updateOne: {
        filter: { ...base, cardId: c.id },
        update: {
          $set: {
            type: c.type,
            title: c.title,
            x: c.x,
            y: c.y,
            width: c.width,
            height: c.height,
            color: c.color,
            zIndex: c.zIndex,
            status: c.status,
            zoneId: c.zoneId || null,
            parentBoardId: c.parentBoardId || 'root',
            noteData: c.noteData,
            liveData: c.liveData,
            mediaData: c.mediaData,
            linkData: c.linkData,
            tableData: c.tableData,
            columnData: c.columnData,
            boardData: c.boardData,
            stickyData: c.stickyData,
            textData: c.textData,
            checklistData: c.checklistData,
          },
          ...insertOwner,
        },
        upsert: true,
      },
    }));
    if (cardOps.length > 0) await Card.bulkWrite(cardOps);

    const connOps = connections.map((conn) => ({
      updateOne: {
        filter: { ...base, connId: conn.id },
        update: {
          $set: {
            fromCardId: conn.fromCardId,
            fromPort: conn.fromPort,
            fromItemId: conn.fromItemId || undefined,
            toCardId: conn.toCardId,
            toPort: conn.toPort,
            toItemId: conn.toItemId || undefined,
            parentBoardId: conn.parentBoardId || 'root',
            label: conn.label || '',
            style: conn.style || 'solid',
            color: conn.color || '#a855f7',
          },
          ...insertOwner,
        },
        upsert: true,
      },
    }));
    if (connOps.length > 0) await Connection.bulkWrite(connOps);

    const zoneOps = zones.map((z) => ({
      updateOne: {
        filter: { ...base, zoneId: z.id },
        update: {
          $set: {
            title: z.title,
            description: z.description || '',
            x: z.x,
            y: z.y,
            width: z.width,
            height: z.height,
            color: z.color || '#8b5cf6',
            parentBoardId: z.parentBoardId || 'root',
          },
          ...insertOwner,
        },
        upsert: true,
      },
    }));
    if (zoneOps.length > 0) await Zone.bulkWrite(zoneOps);

    let version = scope.ws?.syncVersion ?? 0;
    if (scope.ws) {
      const updatedWs = await Workspace.findByIdAndUpdate(
        scope.ws._id,
        { $inc: { syncVersion: 1 } },
        { new: true, select: 'syncVersion' }
      );
      version = updatedWs?.syncVersion ?? version + 1;
    }

    res.json({ success: true, version, timestamp: Date.now() });
  } catch (err) {
    console.error('Erro na sincronização em nuvem do quadro:', err);
    res.status(500).json({ error: 'Erro ao salvar quadro na nuvem' });
  }
});

export default router;
