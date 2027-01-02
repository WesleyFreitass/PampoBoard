import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { z } from 'zod';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

import { authenticateBearerToken } from '../middleware/auth.js';
import { Workspace } from '../models/Workspace.js';
import { Card } from '../models/Card.js';
import { Connection } from '../models/Connection.js';
import { Zone } from '../models/Zone.js';
import { User } from '../models/User.js';

const router = express.Router();
const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads');

function jsonResult(data) {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
  };
}

function genId(prefix) {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

const CARD_DEFAULTS = {
  note: { width: 320, height: 320, color: 'default', status: 'backlog' },
  checklist: { width: 320, height: 240, color: 'emerald', status: 'in_progress' },
  sticky: { width: 210, height: 210, color: 'amber', status: 'in_progress' },
  text: { width: 320, height: 80, color: 'default', status: 'in_progress' },
  table: { width: 480, height: 350, color: 'slate', status: 'in_progress' },
  column: { width: 330, height: 380, color: 'lavender', status: 'in_progress' },
  board: { width: 320, height: 220, color: 'rose', status: 'backlog' },
  media: { width: 340, height: 300, color: 'default', status: 'in_progress' },
  link: { width: 320, height: 220, color: 'cyan', status: 'backlog' },
  live: { width: 320, height: 260, color: 'lavender', status: 'in_progress' },
};

const DEFAULT_TITLES = {
  note: 'Nova Nota',
  checklist: 'Checklist',
  sticky: 'Post-it',
  text: 'Texto',
  table: 'Tabela',
  column: 'Coluna',
  board: 'Sub-Quadro',
  media: 'Mídia',
  link: 'Link Web',
  live: 'Card Vivo',
};

async function resolveScope(workspaceId, user) {
  if (mongoose.isValidObjectId(workspaceId)) {
    const ws = await Workspace.findById(workspaceId);
    if (ws) {
      const uid = user._id.toString();
      const isOwner = ws.userId.toString() === uid;
      const isMember = (ws.members || []).some((m) => m.toString() === uid);
      if (!isOwner && !isMember) return null;
      return { base: { workspaceId }, ws };
    }
  }
  return { base: { workspaceId, userId: user._id }, ws: null };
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

const mapConn = (conn) => ({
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
});

const mapZone = (zDoc) => ({
  id: zDoc.zoneId,
  title: zDoc.title,
  description: zDoc.description,
  x: zDoc.x,
  y: zDoc.y,
  width: zDoc.width,
  height: zDoc.height,
  color: zDoc.color,
  rootBoardId: zDoc.workspaceId,
  parentBoardId: zDoc.parentBoardId,
});

async function loadBoard(workspaceId, user) {
  const scope = await resolveScope(workspaceId, user);
  if (!scope) throw new Error(`Sem acesso ao quadro "${workspaceId}".`);

  const [cards, connections, zones] = await Promise.all([
    Card.find(scope.base),
    Connection.find(scope.base),
    Zone.find(scope.base),
  ]);

  return {
    scope,
    version: scope.ws?.syncVersion ?? 0,
    cards: cards.map(mapCard),
    connections: connections.map(mapConn),
    zones: zones.map(mapZone),
  };
}

async function applyDelta(workspaceId, user, { cards = [], connections = [], zones = [], deleted = {} }) {
  const scope = await resolveScope(workspaceId, user);
  if (!scope) throw new Error(`Sem acesso ao quadro "${workspaceId}".`);

  const { base } = scope;
  const insertOwner = base.userId ? {} : { $setOnInsert: { userId: user._id } };

  const delOps = [];
  if (deleted.cards?.length) delOps.push(Card.deleteMany({ ...base, cardId: { $in: deleted.cards } }));
  if (deleted.connections?.length) delOps.push(Connection.deleteMany({ ...base, connId: { $in: deleted.connections } }));
  if (deleted.zones?.length) delOps.push(Zone.deleteMany({ ...base, zoneId: { $in: deleted.zones } }));
  if (delOps.length) await Promise.all(delOps);

  if (cards.length) {
    await Card.bulkWrite(
      cards.map((c) => ({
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
      }))
    );
  }

  if (connections.length) {
    await Connection.bulkWrite(
      connections.map((conn) => ({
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
      }))
    );
  }

  if (zones.length) {
    await Zone.bulkWrite(
      zones.map((zItem) => ({
        updateOne: {
          filter: { ...base, zoneId: zItem.id },
          update: {
            $set: {
              title: zItem.title,
              description: zItem.description || '',
              x: zItem.x,
              y: zItem.y,
              width: zItem.width,
              height: zItem.height,
              color: zItem.color || '#8b5cf6',
              parentBoardId: zItem.parentBoardId || 'root',
            },
            ...insertOwner,
          },
          upsert: true,
        },
      }))
    );
  }

  let version = scope.ws?.syncVersion ?? 0;
  if (scope.ws) {
    const updatedWs = await Workspace.findByIdAndUpdate(
      scope.ws._id,
      { $inc: { syncVersion: 1 } },
      { new: true, select: 'syncVersion' }
    );
    version = updatedWs?.syncVersion ?? version + 1;
  }

  return { version };
}

function findOpenPosition(existingCards, parentBoardId = 'root', width = 320, height = 300) {
  const siblings = existingCards.filter(
    (c) => (c.parentBoardId || 'root') === parentBoardId && c.status !== 'archived'
  );
  if (!siblings.length) return { x: 80, y: 80 };

  const gap = 48;
  const colW = Math.max(width, 360) + gap;
  const rowH = Math.max(height, 320) + gap;

  for (let row = 0; row < 50; row++) {
    for (let col = 0; col < 4; col++) {
      const cx = 80 + col * colW;
      const cy = 80 + row * rowH;
      const overlaps = siblings.some((c) => {
        const cw = c.width || 320;
        const ch = c.height || 300;
        return cx < c.x + cw + 24 && cx + width + 24 > c.x && cy < c.y + ch + 24 && cy + height + 24 > c.y;
      });
      if (!overlaps) return { x: Math.round(cx), y: Math.round(cy) };
    }
  }
  const maxY = Math.max(...siblings.map((c) => c.y + (c.height || 300)));
  return { x: 80, y: Math.round(maxY + gap) };
}

function buildCard(input, workspaceId, existingCards) {
  const def = CARD_DEFAULTS[input.type] || CARD_DEFAULTS.note;
  const width = input.width ?? def.width;
  const height = input.height ?? def.height;
  const parentBoardId = input.parentBoardId || 'root';
  const pos =
    input.x !== undefined && input.y !== undefined
      ? { x: Math.round(input.x), y: Math.round(input.y) }
      : findOpenPosition(existingCards, parentBoardId, width, height);

  const title = input.title || DEFAULT_TITLES[input.type] || 'Card';
  const card = {
    id: input.id || genId(`card-${input.type}`),
    type: input.type,
    title,
    x: pos.x,
    y: pos.y,
    width,
    height,
    color: input.color || def.color,
    zIndex: input.zIndex ?? 20,
    status: input.status || def.status,
    zoneId: input.zoneId ?? null,
    rootBoardId: workspaceId,
    parentBoardId,
  };

  if (input.type === 'note') {
    card.noteData = {
      title: input.noteData?.title || title,
      body: input.noteData?.body || '',
      checklist: (input.noteData?.checklist || []).map((i, idx) => ({
        id: i.id || genId(`chk-${idx}`),
        text: i.text,
        completed: Boolean(i.completed),
      })),
      tags: input.noteData?.tags || [],
      ...(input.noteData?.codeSnippet ? { codeSnippet: input.noteData.codeSnippet } : {}),
    };
  } else if (input.type === 'checklist') {
    card.checklistData = {
      title: input.checklistData?.title || title,
      items: (input.checklistData?.items || []).map((i, idx) => ({
        id: i.id || genId(`chk-${idx}`),
        text: i.text,
        completed: Boolean(i.completed),
      })),
    };
  } else if (input.type === 'sticky') {
    card.stickyData = {
      text: input.stickyData?.text ?? title,
      color: input.stickyData?.color || 'yellow',
      fontSize: input.stickyData?.fontSize || 'normal',
    };
  } else if (input.type === 'text') {
    card.textData = {
      text: input.textData?.text ?? title,
      fontSize: input.textData?.fontSize || 'h1',
      ...(input.textData?.customFontSize ? { customFontSize: input.textData.customFontSize } : {}),
      color: input.textData?.color || '#f8fafc',
    };
  } else if (input.type === 'table') {
    card.tableData = {
      title: input.tableData?.title || title,
      columns: input.tableData?.columns?.length
        ? input.tableData.columns.map((c, idx) => ({
            id: c.id || `col-${idx + 1}`,
            header: c.header,
            type: c.type || 'text',
            width: c.width || 140,
          }))
        : [
            { id: 'col-1', header: 'Coluna 1', type: 'text', width: 160 },
            { id: 'col-2', header: 'Coluna 2', type: 'text', width: 160 },
          ],
      rows: (input.tableData?.rows || []).map((r, idx) => ({
        id: r.id || `row-${idx + 1}`,
        cells: r.cells || {},
      })),
    };
  } else if (input.type === 'column') {
    card.columnData = {
      title: input.columnData?.title || title,
      items: (input.columnData?.items || []).map((i, idx) => ({
        ...i,
        id: i.id || genId(`item-${idx}`),
      })),
    };
  } else if (input.type === 'board') {
    card.boardData = {
      title: input.boardData?.title || title,
      description: input.boardData?.description || '',
      itemCount: input.boardData?.itemCount ?? 0,
      coverColor: input.boardData?.coverColor || '#3b82f6',
      icon: input.boardData?.icon || 'emblem',
      tags: input.boardData?.tags || [],
    };
  } else if (input.type === 'media') {
    card.mediaData = {
      title: input.mediaData?.title || title,
      mediaType: input.mediaData?.mediaType || 'image',
      ...(input.mediaData || {}),
    };
  } else if (input.type === 'link') {
    card.linkData = {
      url: input.linkData?.url || '',
      title: input.linkData?.title || title,
      description: input.linkData?.description || '',
      status: input.linkData?.status || 'online',
      latencyMs: input.linkData?.latencyMs ?? 0,
      lastChecked: new Date().toISOString(),
      sslSecure: input.linkData?.sslSecure ?? (input.linkData?.url?.startsWith('https://') ?? true),
    };
  } else if (input.type === 'live') {
    card.liveData = {
      title: input.liveData?.title || title,
      mode: input.liveData?.mode || 'trigger',
      value: input.liveData?.value ?? 0,
      isActive: input.liveData?.isActive ?? false,
      status: input.liveData?.status || 'idle',
      min: input.liveData?.min ?? 0,
      max: input.liveData?.max ?? 100,
      step: input.liveData?.step ?? 1,
      unit: input.liveData?.unit || '',
      actionLog: input.liveData?.actionLog || [],
    };
  }

  return card;
}

function inferBestPorts(fromCard, toCard) {
  if (!fromCard || !toCard) return { fromPort: 'right', toPort: 'left' };
  const dx = toCard.x + (toCard.width || 320) / 2 - (fromCard.x + (fromCard.width || 320) / 2);
  const dy = toCard.y + (toCard.height || 300) / 2 - (fromCard.y + (fromCard.height || 300) / 2);
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? { fromPort: 'right', toPort: 'left' } : { fromPort: 'left', toPort: 'right' };
  }
  return dy >= 0 ? { fromPort: 'bottom', toPort: 'top' } : { fromPort: 'top', toPort: 'bottom' };
}

function extractSearchText(card) {
  const p = [card.title || '', card.type, card.status || ''];
  if (card.noteData) {
    p.push(card.noteData.title || '', card.noteData.body || '', ...(card.noteData.tags || []));
    if (card.noteData.checklist) p.push(...card.noteData.checklist.map((i) => i.text));
  }
  if (card.checklistData) p.push(card.checklistData.title || '', ...card.checklistData.items.map((i) => i.text));
  if (card.stickyData) p.push(card.stickyData.text || '');
  if (card.textData) p.push(card.textData.text || '');
  if (card.linkData) p.push(card.linkData.title || '', card.linkData.url || '', card.linkData.description || '');
  if (card.mediaData) p.push(card.mediaData.title || '', card.mediaData.caption || '');
  if (card.tableData) {
    p.push(card.tableData.title || '', ...card.tableData.columns.map((c) => c.header));
    for (const r of card.tableData.rows || []) p.push(...Object.values(r.cells || {}).map(String));
  }
  if (card.columnData) {
    p.push(card.columnData.title || '');
    for (const i of card.columnData.items || []) p.push(i.title || '', i.text || '', i.body || '', i.tag || '');
  }
  if (card.boardData) p.push(card.boardData.title || '', card.boardData.description || '');
  return p.join(' ').toLowerCase();
}

function computeSummary(board, ws, parentBoardId) {
  const cards = parentBoardId
    ? board.cards.filter((c) => (c.parentBoardId || 'root') === parentBoardId)
    : board.cards;
  const zones = parentBoardId
    ? board.zones.filter((z) => (z.parentBoardId || 'root') === parentBoardId)
    : board.zones;
  const connections = parentBoardId
    ? board.connections.filter((c) => (c.parentBoardId || 'root') === parentBoardId)
    : board.connections;

  const active = cards.filter((c) => c.status !== 'archived');
  const byType = {};
  const byStatus = {};
  let totalTasks = 0;
  let completedTasks = 0;
  const pendingTasks = [];

  for (const c of active) {
    byType[c.type] = (byType[c.type] || 0) + 1;
    byStatus[c.status || 'backlog'] = (byStatus[c.status || 'backlog'] || 0) + 1;
    for (const item of c.noteData?.checklist || []) {
      totalTasks++;
      if (item.completed) completedTasks++;
      else pendingTasks.push({ cardId: c.id, cardTitle: c.title, task: item.text });
    }
    for (const item of c.checklistData?.items || []) {
      totalTasks++;
      if (item.completed) completedTasks++;
      else pendingTasks.push({ cardId: c.id, cardTitle: c.title, task: item.text });
    }
    for (const item of c.columnData?.items || []) {
      if (item.done !== undefined) {
        totalTasks++;
        if (item.done) completedTasks++;
        else pendingTasks.push({ cardId: c.id, cardTitle: c.title, task: item.title || item.text || 'Item' });
      }
    }
  }

  const pct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : null;
  const markdown = [
    `# ${ws ? `${ws.icon || '📋'} ${ws.title}` : 'Pampo Board Summary'}`,
    ws?.description ? `> ${ws.description}` : '',
    `- **Sync Version:** ${board.version}`,
    `- **Active Cards:** ${active.length}`,
    `- **Zones:** ${zones.length}`,
    `- **Connections:** ${connections.length}`,
    totalTasks > 0 ? `- **Tasks:** ${completedTasks}/${totalTasks} (${pct}%)` : '- **Tasks:** 0',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    stats: { version: board.version, activeCards: active.length, zones: zones.length, connections: connections.length, byType, byStatus, tasks: { total: totalTasks, completed: completedTasks, pending: totalTasks - completedTasks, completionPct: pct } },
    pendingTasks,
    markdown,
  };
}

// ---- Zod Schemas ----
const cardTypeEnum = z.enum(['note', 'sticky', 'text', 'checklist', 'live', 'media', 'link', 'table', 'column', 'board']);
const cardColorEnum = z.enum(['default', 'slate', 'lavender', 'emerald', 'amber', 'rose', 'cyan']);
const cardStatusEnum = z.enum(['backlog', 'in_progress', 'done', 'archived']);
const portEnum = z.enum(['top', 'right', 'bottom', 'left']);

const checklistItemSchema = z.object({
  id: z.string().optional(),
  text: z.string(),
  completed: z.boolean().optional().default(false),
});

const cardInputSchema = z.object({
  id: z.string().optional(),
  type: cardTypeEnum,
  title: z.string().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  color: cardColorEnum.optional(),
  zIndex: z.number().optional(),
  status: cardStatusEnum.optional(),
  zoneId: z.string().nullable().optional(),
  parentBoardId: z.string().optional().default('root'),
  noteData: z.object({ title: z.string().optional(), body: z.string().optional(), checklist: z.array(checklistItemSchema).optional(), codeSnippet: z.object({ code: z.string(), language: z.string() }).optional(), tags: z.array(z.string()).optional() }).optional(),
  checklistData: z.object({ title: z.string().optional(), items: z.array(checklistItemSchema) }).optional(),
  stickyData: z.object({ text: z.string(), color: z.string().optional(), fontSize: z.enum(['small', 'normal', 'large', 'xlarge']).optional() }).optional(),
  textData: z.object({ text: z.string(), fontSize: z.enum(['h1', 'h2', 'h3', 'body']).optional(), customFontSize: z.number().optional(), color: z.string().optional() }).optional(),
  liveData: z.object({ title: z.string().optional(), mode: z.enum(['counter', 'toggle', 'trigger', 'slider']).optional(), value: z.number().optional(), isActive: z.boolean().optional(), min: z.number().optional(), max: z.number().optional(), step: z.number().optional(), unit: z.string().optional() }).optional(),
  mediaData: z.object({ title: z.string().optional(), mediaType: z.enum(['3d', 'audio', 'image']), modelGeometry: z.enum(['torus', 'dodecahedron', 'cube', 'knot', 'cylinder']).optional(), wireframe: z.boolean().optional(), modelColor: z.string().optional(), autoRotate: z.boolean().optional(), imageUrl: z.string().optional(), caption: z.string().optional() }).optional(),
  linkData: z.object({ url: z.string(), title: z.string().optional(), description: z.string().optional(), sslSecure: z.boolean().optional() }).optional(),
  tableData: z.object({ title: z.string().optional(), columns: z.array(z.object({ id: z.string().optional(), header: z.string(), type: z.enum(['text', 'number', 'status', 'checkbox']).optional(), width: z.number().optional() })), rows: z.array(z.object({ id: z.string().optional(), cells: z.record(z.union([z.string(), z.number(), z.boolean()])) })).optional() }).optional(),
  columnData: z.object({ title: z.string().optional(), items: z.array(z.object({ id: z.string().optional(), type: z.enum(['note', 'checklist', 'table', 'link', 'task', 'media']).optional(), title: z.string().optional(), text: z.string().optional(), done: z.boolean().optional(), body: z.string().optional(), tag: z.string().optional() })) }).optional(),
  boardData: z.object({ title: z.string().optional(), description: z.string().optional(), coverColor: z.string().optional(), icon: z.string().optional(), tags: z.array(z.string()).optional() }).optional(),
});

function createPampoMcpServer(user) {
  const server = new McpServer({
    name: 'pampoboard',
    version: '1.0.0',
  });

  // ---- Account ----
  server.tool('get_me', 'Get the currently authenticated Pampo Board user profile.', {}, async () =>
    jsonResult({ id: user._id.toString(), name: user.name, email: user.email, avatar: user.avatar, role: user.role })
  );

  // ---- Workspaces & Collaboration ----
  server.tool('list_workspaces', 'List all Pampo Board workspaces owned by or shared with you.', {}, async () => {
    const workspaces = await Workspace.find({ $or: [{ userId: user._id }, { members: user._id }] }).sort({ createdAt: 1 });
    return jsonResult({
      count: workspaces.length,
      workspaces: workspaces.map((w) => {
        const isOwner = w.userId.toString() === user._id.toString();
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
          memberCount: (w.members || []).length,
          updatedAt: w.updatedAt.getTime(),
        };
      }),
    });
  });

  server.tool(
    'create_workspace',
    'Create a new Pampo Board workspace (project board).',
    { title: z.string().min(1), description: z.string().optional(), color: z.string().optional(), icon: z.string().optional() },
    async ({ title, description, color, icon }) => {
      const ws = await Workspace.create({
        userId: user._id,
        title: title.trim(),
        description: description || '',
        color: color || '#3b82f6',
        icon: icon || '📁',
      });
      return jsonResult({ id: ws._id.toString(), title: ws.title, description: ws.description, color: ws.color, icon: ws.icon, updatedAt: ws.updatedAt.getTime() });
    }
  );

  server.tool(
    'update_workspace',
    'Update workspace title, description, color, icon, or toggle public sharing (isPublic). Owner only.',
    { workspaceId: z.string().min(1), title: z.string().optional(), description: z.string().optional(), color: z.string().optional(), icon: z.string().optional(), isPublic: z.boolean().optional() },
    async ({ workspaceId, title, description, color, icon, isPublic }) => {
      const ws = await Workspace.findOne({ _id: workspaceId, userId: user._id });
      if (!ws) throw new Error('Quadro não encontrado ou sem permissão.');
      if (title) ws.title = title.trim();
      if (description !== undefined) ws.description = description;
      if (color) ws.color = color;
      if (icon) ws.icon = icon;
      if (isPublic !== undefined) {
        ws.isPublic = isPublic;
        if (isPublic && !ws.shareToken) ws.shareToken = crypto.randomBytes(16).toString('hex');
      }
      await ws.save();
      return jsonResult({ id: ws._id.toString(), title: ws.title, description: ws.description, color: ws.color, icon: ws.icon, isPublic: ws.isPublic, shareToken: ws.shareToken });
    }
  );

  server.tool(
    'delete_workspace',
    'Permanently delete a workspace and all its cards, zones, and connections. Owner only.',
    { workspaceId: z.string().min(1) },
    async ({ workspaceId }) => {
      const ws = await Workspace.findOne({ _id: workspaceId, userId: user._id });
      if (!ws) throw new Error('Quadro não encontrado ou sem permissão.');
      const idStr = ws._id.toString();
      await Promise.all([
        Workspace.deleteOne({ _id: ws._id }),
        Card.deleteMany({ workspaceId: idStr }),
        Connection.deleteMany({ workspaceId: idStr }),
        Zone.deleteMany({ workspaceId: idStr }),
      ]);
      return jsonResult({ deleted: true, workspaceId: idStr });
    }
  );

  server.tool('list_workspace_members', 'List owner and collaborators of a workspace.', { workspaceId: z.string().min(1) }, async ({ workspaceId }) => {
    const ws = await Workspace.findOne({ _id: workspaceId, $or: [{ userId: user._id }, { members: user._id }] });
    if (!ws) throw new Error('Quadro não encontrado.');
    const users = await User.find({ _id: { $in: [ws.userId, ...(ws.members || [])] } }).select('name avatar email');
    const byId = new Map(users.map((u) => [u._id.toString(), u]));
    const fmt = (id, role) => {
      const u = byId.get(id.toString());
      return { id: id.toString(), name: u?.name || 'Usuário', email: u?.email || '', role };
    };
    return jsonResult({ members: [fmt(ws.userId, 'owner'), ...(ws.members || []).map((m) => fmt(m, 'editor'))] });
  });

  server.tool('create_workspace_invite', 'Enable or get the collaborative edit invite token for a workspace. Owner only.', { workspaceId: z.string().min(1) }, async ({ workspaceId }) => {
    const ws = await Workspace.findOne({ _id: workspaceId, userId: user._id });
    if (!ws) throw new Error('Quadro não encontrado.');
    if (!ws.inviteToken) {
      ws.inviteToken = crypto.randomBytes(18).toString('hex');
      await ws.save();
    }
    return jsonResult({ inviteToken: ws.inviteToken, inviteUrl: `https://pampoboard.pampo.tech/?invite=${ws.inviteToken}` });
  });

  server.tool('revoke_workspace_invite', 'Disable the invite link for a workspace. Owner only.', { workspaceId: z.string().min(1) }, async ({ workspaceId }) => {
    const ws = await Workspace.findOneAndUpdate({ _id: workspaceId, userId: user._id }, { $unset: { inviteToken: 1 } });
    if (!ws) throw new Error('Quadro não encontrado.');
    return jsonResult({ success: true });
  });

  server.tool('join_workspace', 'Join a shared workspace using an invite token.', { inviteToken: z.string().min(1) }, async ({ inviteToken }) => {
    const ws = await Workspace.findOne({ inviteToken });
    if (!ws) throw new Error('Convite inválido ou desativado.');
    if (ws.userId.toString() !== user._id.toString()) {
      await Workspace.updateOne({ _id: ws._id }, { $addToSet: { members: user._id } });
    }
    return jsonResult({ joined: true, workspaceId: ws._id.toString(), title: ws.title });
  });

  server.tool('remove_workspace_member', 'Remove a collaborator (owner only) or pass userId="me" to leave.', { workspaceId: z.string().min(1), userId: z.string().min(1) }, async ({ workspaceId, userId }) => {
    const ws = await Workspace.findById(workspaceId);
    if (!ws) throw new Error('Quadro não encontrado.');
    const me = user._id.toString();
    const targetId = userId === 'me' ? me : userId;
    if (ws.userId.toString() !== me && targetId !== me) throw new Error('Sem permissão.');
    if (targetId === ws.userId.toString()) throw new Error('O dono não pode ser removido.');
    await Workspace.updateOne({ _id: ws._id }, { $pull: { members: targetId } });
    return jsonResult({ success: true });
  });

  // ---- Boards, Search & Summary ----
  server.tool(
    'get_board',
    'Get all cards, zones, and connections of a workspace with optional filters.',
    { workspaceId: z.string().min(1), parentBoardId: z.string().optional(), type: cardTypeEnum.optional(), status: cardStatusEnum.optional(), zoneId: z.string().optional(), includeArchived: z.boolean().optional().default(false) },
    async ({ workspaceId, parentBoardId, type, status, zoneId, includeArchived }) => {
      const board = await loadBoard(workspaceId, user);
      let { cards, zones, connections } = board;
      if (parentBoardId) {
        cards = cards.filter((c) => (c.parentBoardId || 'root') === parentBoardId);
        zones = zones.filter((zItem) => (zItem.parentBoardId || 'root') === parentBoardId);
        connections = connections.filter((c) => (c.parentBoardId || 'root') === parentBoardId);
      }
      if (type) cards = cards.filter((c) => c.type === type);
      if (status) cards = cards.filter((c) => (c.status || 'backlog') === status);
      else if (!includeArchived) cards = cards.filter((c) => c.status !== 'archived');
      if (zoneId) cards = cards.filter((c) => c.zoneId === zoneId);
      return jsonResult({ workspaceId, version: board.version, counts: { cards: cards.length, zones: zones.length, connections: connections.length }, cards, zones, connections });
    }
  );

  server.tool('get_board_version', 'Get lightweight syncVersion of a workspace.', { workspaceId: z.string().min(1) }, async ({ workspaceId }) => {
    const scope = await resolveScope(workspaceId, user);
    if (!scope) throw new Error('Sem acesso.');
    return jsonResult({ workspaceId, version: scope.ws?.syncVersion ?? 0 });
  });

  server.tool('get_board_summary', 'Get executive summary, card counts, checklist progress, and pending tasks.', { workspaceId: z.string().min(1), parentBoardId: z.string().optional() }, async ({ workspaceId, parentBoardId }) => {
    const board = await loadBoard(workspaceId, user);
    return jsonResult(computeSummary(board, board.scope.ws, parentBoardId));
  });

  server.tool(
    'search_cards',
    'Full-text search across cards in a workspace or across all your workspaces.',
    { query: z.string().min(1), workspaceId: z.string().optional(), type: cardTypeEnum.optional(), includeArchived: z.boolean().optional().default(false) },
    async ({ query, workspaceId, type, includeArchived }) => {
      const q = query.toLowerCase().trim();
      const wsList = workspaceId
        ? [{ id: workspaceId, title: workspaceId }]
        : (await Workspace.find({ $or: [{ userId: user._id }, { members: user._id }] })).map((w) => ({ id: w._id.toString(), title: w.title }));

      const matches = [];
      for (const w of wsList) {
        const board = await loadBoard(w.id, user);
        for (const c of board.cards) {
          if (!includeArchived && c.status === 'archived') continue;
          if (type && c.type !== type) continue;
          if (extractSearchText(c).includes(q)) matches.push({ workspaceId: w.id, workspaceTitle: w.title, card: c });
        }
      }
      return jsonResult({ query, totalMatches: matches.length, matches });
    }
  );

  server.tool('get_card', 'Get detailed card data, zone, connections, and child cards if sub-board.', { workspaceId: z.string().min(1), cardId: z.string().min(1) }, async ({ workspaceId, cardId }) => {
    const board = await loadBoard(workspaceId, user);
    const card = board.cards.find((c) => c.id === cardId);
    if (!card) throw new Error(`Card "${cardId}" não encontrado.`);
    return jsonResult({
      card,
      zone: card.zoneId ? board.zones.find((zItem) => zItem.id === card.zoneId) || null : null,
      incomingConnections: board.connections.filter((c) => c.toCardId === cardId),
      outgoingConnections: board.connections.filter((c) => c.fromCardId === cardId),
      ...(card.type === 'board' ? { childCards: board.cards.filter((c) => c.parentBoardId === cardId && c.status !== 'archived') } : {}),
    });
  });

  // ---- Cards CRUD ----
  server.tool(
    'create_card',
    'Create a new card (note, sticky, text, checklist, live, media, link, table, column, board) with automatic placement if x/y omitted.',
    { workspaceId: z.string().min(1), card: cardInputSchema },
    async ({ workspaceId, card: input }) => {
      const board = await loadBoard(workspaceId, user);
      const newCard = buildCard(input, workspaceId, board.cards);
      const { version } = await applyDelta(workspaceId, user, { cards: [newCard] });
      return jsonResult({ created: true, version, card: newCard });
    }
  );

  server.tool(
    'create_cards_batch',
    'Atomically create multiple cards, zones, and connections in one call. Ideal for building full boards/diagrams.',
    {
      workspaceId: z.string().min(1),
      cards: z.array(cardInputSchema).optional().default([]),
      zones: z.array(z.object({ id: z.string().optional(), title: z.string(), description: z.string().optional(), x: z.number(), y: z.number(), width: z.number().optional().default(640), height: z.number().optional().default(420), color: z.string().optional().default('#8b5cf6'), parentBoardId: z.string().optional().default('root') })).optional().default([]),
      connections: z.array(z.object({ id: z.string().optional(), fromCardId: z.string(), fromPort: portEnum.optional(), toCardId: z.string(), toPort: portEnum.optional(), label: z.string().optional(), style: z.enum(['solid', 'dashed', 'pulse']).optional().default('solid'), color: z.string().optional().default('#a855f7'), parentBoardId: z.string().optional().default('root') })).optional().default([]),
    },
    async ({ workspaceId, cards: cardInputs, zones: zoneInputs, connections: connInputs }) => {
      const board = await loadBoard(workspaceId, user);
      const running = [...board.cards];
      const createdCards = [];
      for (const ci of cardInputs) {
        const built = buildCard(ci, workspaceId, running);
        running.push(built);
        createdCards.push(built);
      }
      const createdZones = zoneInputs.map((zIn) => ({
        id: zIn.id || genId('zone'),
        title: zIn.title,
        description: zIn.description || '',
        x: Math.round(zIn.x),
        y: Math.round(zIn.y),
        width: Math.round(zIn.width),
        height: Math.round(zIn.height),
        color: zIn.color,
        rootBoardId: workspaceId,
        parentBoardId: zIn.parentBoardId || 'root',
      }));
      const byId = new Map(running.map((c) => [c.id, c]));
      const createdConnections = connInputs.map((cIn) => {
        const best = inferBestPorts(byId.get(cIn.fromCardId), byId.get(cIn.toCardId));
        return {
          id: cIn.id || genId('conn'),
          fromCardId: cIn.fromCardId,
          fromPort: cIn.fromPort || best.fromPort,
          toCardId: cIn.toCardId,
          toPort: cIn.toPort || best.toPort,
          label: cIn.label || '',
          style: cIn.style || 'solid',
          color: cIn.color || '#a855f7',
          rootBoardId: workspaceId,
          parentBoardId: cIn.parentBoardId || 'root',
        };
      });
      const { version } = await applyDelta(workspaceId, user, { cards: createdCards, zones: createdZones, connections: createdConnections });
      return jsonResult({ created: true, version, counts: { cards: createdCards.length, zones: createdZones.length, connections: createdConnections.length }, cards: createdCards, zones: createdZones, connections: createdConnections });
    }
  );

  server.tool(
    'update_card',
    'Partially update an existing card (position, size, title, status, color, zoneId, or type-specific *Data).',
    { workspaceId: z.string().min(1), cardId: z.string().min(1), updates: z.record(z.unknown()) },
    async ({ workspaceId, cardId, updates }) => {
      const board = await loadBoard(workspaceId, user);
      const existing = board.cards.find((c) => c.id === cardId);
      if (!existing) throw new Error(`Card "${cardId}" não encontrado.`);
      const dataKeys = ['noteData', 'checklistData', 'stickyData', 'textData', 'liveData', 'mediaData', 'linkData', 'tableData', 'columnData', 'boardData'];
      const updated = { ...existing, ...updates, id: existing.id, type: existing.type };
      for (const k of dataKeys) {
        if (updates[k] && typeof updates[k] === 'object') {
          updated[k] = { ...(existing[k] || {}), ...updates[k] };
        }
      }
      const { version } = await applyDelta(workspaceId, user, { cards: [updated] });
      return jsonResult({ updated: true, version, card: updated });
    }
  );

  server.tool(
    'delete_cards',
    'Delete one or more cards and optionally their attached connections.',
    { workspaceId: z.string().min(1), cardIds: z.array(z.string().min(1)).min(1), deleteConnections: z.boolean().optional().default(true) },
    async ({ workspaceId, cardIds, deleteConnections }) => {
      const board = await loadBoard(workspaceId, user);
      const idSet = new Set(cardIds);
      const connIds = deleteConnections
        ? board.connections.filter((c) => idSet.has(c.fromCardId) || idSet.has(c.toCardId)).map((c) => c.id)
        : [];
      const { version } = await applyDelta(workspaceId, user, { deleted: { cards: cardIds, connections: connIds } });
      return jsonResult({ deleted: true, version, deletedCardIds: cardIds, deletedConnectionIds: connIds });
    }
  );

  server.tool(
    'move_cards',
    'Reposition one or more cards (x/y or dx/dy) or change zoneId/parentBoardId.',
    { workspaceId: z.string().min(1), moves: z.array(z.object({ cardId: z.string().min(1), x: z.number().optional(), y: z.number().optional(), dx: z.number().optional(), dy: z.number().optional(), zoneId: z.string().nullable().optional(), parentBoardId: z.string().optional() })).min(1) },
    async ({ workspaceId, moves }) => {
      const board = await loadBoard(workspaceId, user);
      const byId = new Map(board.cards.map((c) => [c.id, c]));
      const updated = moves.map((m) => {
        const c = byId.get(m.cardId);
        if (!c) throw new Error(`Card "${m.cardId}" não encontrado.`);
        return {
          ...c,
          x: m.x !== undefined ? Math.round(m.x) : Math.round(c.x + (m.dx || 0)),
          y: m.y !== undefined ? Math.round(m.y) : Math.round(c.y + (m.dy || 0)),
          ...(m.zoneId !== undefined ? { zoneId: m.zoneId } : {}),
          ...(m.parentBoardId !== undefined ? { parentBoardId: m.parentBoardId } : {}),
        };
      });
      const { version } = await applyDelta(workspaceId, user, { cards: updated });
      return jsonResult({ moved: updated.length, version });
    }
  );

  server.tool(
    'toggle_checklist_item',
    'Toggle, set, add, or remove checklist items on a checklist or note card.',
    { workspaceId: z.string().min(1), cardId: z.string().min(1), action: z.enum(['toggle', 'set', 'add', 'remove']), itemId: z.string().optional(), text: z.string().optional(), completed: z.boolean().optional() },
    async ({ workspaceId, cardId, action, itemId, text, completed }) => {
      const board = await loadBoard(workspaceId, user);
      const card = board.cards.find((c) => c.id === cardId);
      if (!card || (card.type !== 'checklist' && card.type !== 'note')) throw new Error('Card não encontrado ou não é checklist/note.');
      const items = [...(card.type === 'checklist' ? card.checklistData?.items || [] : card.noteData?.checklist || [])];
      if (action === 'add') {
        if (!text) throw new Error('"text" é obrigatório.');
        items.push({ id: genId('chk'), text, completed: Boolean(completed) });
      } else {
        const idx = items.findIndex((i) => (itemId && i.id === itemId) || (!itemId && text && i.text.toLowerCase() === text.toLowerCase()));
        if (idx === -1) throw new Error('Item não encontrado.');
        if (action === 'remove') items.splice(idx, 1);
        else if (action === 'toggle') items[idx] = { ...items[idx], completed: !items[idx].completed };
        else if (action === 'set') items[idx] = { ...items[idx], completed: Boolean(completed) };
      }
      const updated =
        card.type === 'checklist'
          ? { ...card, checklistData: { title: card.checklistData?.title || card.title, items } }
          : { ...card, noteData: { title: card.noteData?.title || card.title, body: card.noteData?.body || '', ...card.noteData, checklist: items } };
      const { version } = await applyDelta(workspaceId, user, { cards: [updated] });
      return jsonResult({ updated: true, version, items });
    }
  );

  server.tool(
    'update_table_card',
    'Add, update, or delete rows/columns on a table card.',
    { workspaceId: z.string().min(1), cardId: z.string().min(1), action: z.enum(['add_row', 'update_row', 'delete_row', 'add_column', 'delete_column']), rowId: z.string().optional(), cells: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(), column: z.object({ id: z.string().optional(), header: z.string(), type: z.enum(['text', 'number', 'status', 'checkbox']).optional(), width: z.number().optional() }).optional(), columnId: z.string().optional() },
    async ({ workspaceId, cardId, action, rowId, cells, column, columnId }) => {
      const board = await loadBoard(workspaceId, user);
      const card = board.cards.find((c) => c.id === cardId);
      if (!card || card.type !== 'table' || !card.tableData) throw new Error('Card tabela não encontrado.');
      const columns = [...card.tableData.columns];
      const rows = [...card.tableData.rows];
      if (action === 'add_row') rows.push({ id: rowId || genId('row'), cells: cells || {} });
      else if (action === 'update_row') {
        const idx = rows.findIndex((r) => r.id === rowId);
        if (idx === -1) throw new Error('Linha não encontrada.');
        rows[idx] = { ...rows[idx], cells: { ...rows[idx].cells, ...(cells || {}) } };
      } else if (action === 'delete_row') {
        const idx = rows.findIndex((r) => r.id === rowId);
        if (idx === -1) throw new Error('Linha não encontrada.');
        rows.splice(idx, 1);
      } else if (action === 'add_column') {
        if (!column) throw new Error('"column" obrigatório.');
        columns.push({ id: column.id || genId('col'), header: column.header, type: column.type || 'text', width: column.width || 140 });
      } else if (action === 'delete_column') {
        const idx = columns.findIndex((c) => c.id === columnId);
        if (idx === -1) throw new Error('Coluna não encontrada.');
        columns.splice(idx, 1);
        for (const r of rows) delete r.cells[columnId];
      }
      const updated = { ...card, tableData: { ...card.tableData, columns, rows } };
      const { version } = await applyDelta(workspaceId, user, { cards: [updated] });
      return jsonResult({ updated: true, version, tableData: updated.tableData });
    }
  );

  server.tool(
    'update_column_card',
    'Add, update, toggle, or remove items inside a column (Milanote stack) card.',
    { workspaceId: z.string().min(1), cardId: z.string().min(1), action: z.enum(['add_item', 'update_item', 'toggle_item', 'remove_item']), itemId: z.string().optional(), item: z.object({ type: z.enum(['note', 'checklist', 'table', 'link', 'task', 'media']).optional(), title: z.string().optional(), text: z.string().optional(), done: z.boolean().optional(), body: z.string().optional(), tag: z.string().optional() }).optional() },
    async ({ workspaceId, cardId, action, itemId, item }) => {
      const board = await loadBoard(workspaceId, user);
      const card = board.cards.find((c) => c.id === cardId);
      if (!card || card.type !== 'column') throw new Error('Card coluna não encontrado.');
      const items = [...(card.columnData?.items || [])];
      if (action === 'add_item') {
        if (!item) throw new Error('"item" obrigatório.');
        items.push({ id: genId('item'), ...item });
      } else {
        const idx = items.findIndex((i) => i.id === itemId);
        if (idx === -1) throw new Error('Item não encontrado.');
        if (action === 'remove_item') items.splice(idx, 1);
        else if (action === 'toggle_item') items[idx] = { ...items[idx], done: !items[idx].done };
        else if (action === 'update_item') items[idx] = { ...items[idx], ...(item || {}) };
      }
      const updated = { ...card, columnData: { title: card.columnData?.title || card.title, items } };
      const { version } = await applyDelta(workspaceId, user, { cards: [updated] });
      return jsonResult({ updated: true, version, columnData: updated.columnData });
    }
  );

  server.tool(
    'auto_layout_cards',
    'Automatically arrange cards in a clean grid, horizontal row, or vertical column.',
    { workspaceId: z.string().min(1), cardIds: z.array(z.string()).optional(), parentBoardId: z.string().optional().default('root'), layout: z.enum(['grid', 'row', 'column']).optional().default('grid'), columns: z.number().int().min(1).max(12).optional().default(3), startX: z.number().optional().default(80), startY: z.number().optional().default(80), gapX: z.number().optional().default(48), gapY: z.number().optional().default(48) },
    async ({ workspaceId, cardIds, parentBoardId, layout, columns, startX, startY, gapX, gapY }) => {
      const board = await loadBoard(workspaceId, user);
      const targets = cardIds?.length
        ? board.cards.filter((c) => cardIds.includes(c.id))
        : board.cards.filter((c) => (c.parentBoardId || 'root') === parentBoardId && c.status !== 'archived');
      if (!targets.length) return jsonResult({ arranged: 0 });
      const maxW = Math.max(...targets.map((c) => c.width || 320));
      const maxH = Math.max(...targets.map((c) => c.height || 300));
      const updated = targets.map((c, idx) => {
        const x = layout === 'column' ? startX : startX + (layout === 'row' ? idx : idx % columns) * (maxW + gapX);
        const y = layout === 'row' ? startY : startY + (layout === 'column' ? idx : Math.floor(idx / columns)) * (maxH + gapY);
        return { ...c, x: Math.round(x), y: Math.round(y) };
      });
      const { version } = await applyDelta(workspaceId, user, { cards: updated });
      return jsonResult({ arranged: updated.length, layout, version });
    }
  );

  // ---- Zones ----
  server.tool(
    'create_zone',
    'Create a bounding zone/frame. Pass wrapCardIds to automatically wrap those cards with padding.',
    { workspaceId: z.string().min(1), title: z.string().min(1), description: z.string().optional().default(''), color: z.string().optional().default('#8b5cf6'), x: z.number().optional(), y: z.number().optional(), width: z.number().optional(), height: z.number().optional(), parentBoardId: z.string().optional().default('root'), wrapCardIds: z.array(z.string()).optional(), padding: z.number().optional().default(48) },
    async ({ workspaceId, title, description, color, x, y, width, height, parentBoardId, wrapCardIds, padding }) => {
      const board = await loadBoard(workspaceId, user);
      const zoneId = genId('zone');
      let bounds = { x: x ?? 40, y: y ?? 40, width: width ?? 640, height: height ?? 420 };
      const cardsToUpdate = [];
      if (wrapCardIds?.length) {
        const matched = board.cards.filter((c) => wrapCardIds.includes(c.id));
        if (matched.length) {
          const minX = Math.min(...matched.map((c) => c.x));
          const minY = Math.min(...matched.map((c) => c.y));
          const maxX = Math.max(...matched.map((c) => c.x + (c.width || 320)));
          const maxY = Math.max(...matched.map((c) => c.y + (c.height || 300)));
          bounds = {
            x: x ?? minX - padding,
            y: y ?? minY - padding - 24,
            width: width ?? maxX - minX + padding * 2,
            height: height ?? maxY - minY + padding * 2 + 24,
          };
          for (const c of matched) cardsToUpdate.push({ ...c, zoneId });
        }
      }
      const newZone = { id: zoneId, title, description, x: Math.round(bounds.x), y: Math.round(bounds.y), width: Math.round(bounds.width), height: Math.round(bounds.height), color, rootBoardId: workspaceId, parentBoardId };
      const { version } = await applyDelta(workspaceId, user, { zones: [newZone], cards: cardsToUpdate });
      return jsonResult({ created: true, version, zone: newZone, wrappedCards: cardsToUpdate.length });
    }
  );

  server.tool(
    'update_zone',
    'Update zone metadata, position, or dimensions (optionally shifting contained cards).',
    { workspaceId: z.string().min(1), zoneId: z.string().min(1), title: z.string().optional(), description: z.string().optional(), color: z.string().optional(), x: z.number().optional(), y: z.number().optional(), width: z.number().optional(), height: z.number().optional(), moveContainedCards: z.boolean().optional().default(false) },
    async ({ workspaceId, zoneId, title, description, color, x, y, width, height, moveContainedCards }) => {
      const board = await loadBoard(workspaceId, user);
      const existing = board.zones.find((zItem) => zItem.id === zoneId);
      if (!existing) throw new Error(`Zona "${zoneId}" não encontrada.`);
      const nextX = x !== undefined ? Math.round(x) : existing.x;
      const nextY = y !== undefined ? Math.round(y) : existing.y;
      const dx = nextX - existing.x;
      const dy = nextY - existing.y;
      const updatedZone = { ...existing, ...(title !== undefined ? { title } : {}), ...(description !== undefined ? { description } : {}), ...(color !== undefined ? { color } : {}), x: nextX, y: nextY, ...(width !== undefined ? { width: Math.round(width) } : {}), ...(height !== undefined ? { height: Math.round(height) } : {}) };
      const shifted = moveContainedCards && (dx || dy) ? board.cards.filter((c) => c.zoneId === zoneId).map((c) => ({ ...c, x: c.x + dx, y: c.y + dy })) : [];
      const { version } = await applyDelta(workspaceId, user, { zones: [updatedZone], cards: shifted });
      return jsonResult({ updated: true, version, zone: updatedZone, shiftedCards: shifted.length });
    }
  );

  server.tool('delete_zones', 'Delete one or more zones (unlinks cards inside them).', { workspaceId: z.string().min(1), zoneIds: z.array(z.string().min(1)).min(1) }, async ({ workspaceId, zoneIds }) => {
    const board = await loadBoard(workspaceId, user);
    const set = new Set(zoneIds);
    const unlinked = board.cards.filter((c) => c.zoneId && set.has(c.zoneId)).map((c) => ({ ...c, zoneId: null }));
    const { version } = await applyDelta(workspaceId, user, { cards: unlinked, deleted: { zones: zoneIds } });
    return jsonResult({ deleted: true, version, deletedZoneIds: zoneIds });
  });

  // ---- Connections ----
  server.tool(
    'create_connection',
    'Connect two cards with a Bezier arrow (auto-infers best ports if omitted).',
    { workspaceId: z.string().min(1), fromCardId: z.string().min(1), toCardId: z.string().min(1), fromPort: portEnum.optional(), toPort: portEnum.optional(), label: z.string().optional().default(''), style: z.enum(['solid', 'dashed', 'pulse']).optional().default('solid'), color: z.string().optional().default('#a855f7'), parentBoardId: z.string().optional().default('root') },
    async ({ workspaceId, fromCardId, toCardId, fromPort, toPort, label, style, color, parentBoardId }) => {
      const board = await loadBoard(workspaceId, user);
      const best = inferBestPorts(board.cards.find((c) => c.id === fromCardId), board.cards.find((c) => c.id === toCardId));
      const newConn = { id: genId('conn'), fromCardId, fromPort: fromPort || best.fromPort, toCardId, toPort: toPort || best.toPort, label, style, color, rootBoardId: workspaceId, parentBoardId };
      const { version } = await applyDelta(workspaceId, user, { connections: [newConn] });
      return jsonResult({ created: true, version, connection: newConn });
    }
  );

  server.tool(
    'update_connection',
    'Update connection label, style, color, or ports.',
    { workspaceId: z.string().min(1), connectionId: z.string().min(1), label: z.string().optional(), style: z.enum(['solid', 'dashed', 'pulse']).optional(), color: z.string().optional(), fromPort: portEnum.optional(), toPort: portEnum.optional() },
    async ({ workspaceId, connectionId, label, style, color, fromPort, toPort }) => {
      const board = await loadBoard(workspaceId, user);
      const existing = board.connections.find((c) => c.id === connectionId);
      if (!existing) throw new Error(`Conexão "${connectionId}" não encontrada.`);
      const updated = { ...existing, ...(label !== undefined ? { label } : {}), ...(style !== undefined ? { style } : {}), ...(color !== undefined ? { color } : {}), ...(fromPort !== undefined ? { fromPort } : {}), ...(toPort !== undefined ? { toPort } : {}) };
      const { version } = await applyDelta(workspaceId, user, { connections: [updated] });
      return jsonResult({ updated: true, version, connection: updated });
    }
  );

  server.tool('delete_connections', 'Delete one or more connections.', { workspaceId: z.string().min(1), connectionIds: z.array(z.string().min(1)).min(1) }, async ({ workspaceId, connectionIds }) => {
    const { version } = await applyDelta(workspaceId, user, { deleted: { connections: connectionIds } });
    return jsonResult({ deleted: true, version, deletedConnectionIds: connectionIds });
  });

  // ---- Media Upload ----
  server.tool(
    'upload_image_base64',
    'Upload a base64 image dataUrl and optionally create a media card on a workspace.',
    { dataUrl: z.string().min(1), createCardInWorkspaceId: z.string().optional(), cardTitle: z.string().optional(), caption: z.string().optional(), x: z.number().optional(), y: z.number().optional() },
    async ({ dataUrl, createCardInWorkspaceId, cardTitle, caption, x, y }) => {
      const matches = dataUrl.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (!matches) throw new Error('Formato base64 dataUrl inválido.');
      const ext = matches[1].split('/')[1] || 'png';
      const buffer = Buffer.from(matches[2], 'base64');
      if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      const filename = `mcp-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
      fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
      const url = `/uploads/${filename}`;
      if (!createCardInWorkspaceId) return jsonResult({ url, filename, size: buffer.length });

      const board = await loadBoard(createCardInWorkspaceId, user);
      const card = buildCard({ type: 'media', title: cardTitle || 'Imagem', x, y, mediaData: { title: cardTitle || 'Imagem', mediaType: 'image', imageUrl: url, caption: caption || '' } }, createCardInWorkspaceId, board.cards);
      const { version } = await applyDelta(createCardInWorkspaceId, user, { cards: [card] });
      return jsonResult({ url, filename, card, version });
    }
  );

  // ---- Resources ----
  server.resource('workspaces', 'pampoboard://workspaces', { description: 'List all accessible workspaces', mimeType: 'application/json' }, async (uri) => {
    const ws = await Workspace.find({ $or: [{ userId: user._id }, { members: user._id }] }).sort({ createdAt: 1 });
    return { contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(ws.map((w) => ({ id: w._id.toString(), title: w.title, description: w.description, icon: w.icon, color: w.color })), null, 2) }] };
  });

  server.resource('workspace-board', new ResourceTemplate('pampoboard://workspace/{workspaceId}', { list: undefined }), { description: 'Full JSON state of a workspace', mimeType: 'application/json' }, async (uri, { workspaceId }) => {
    const board = await loadBoard(String(workspaceId), user);
    return { contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify({ version: board.version, cards: board.cards, zones: board.zones, connections: board.connections }, null, 2) }] };
  });

  server.resource('workspace-summary', new ResourceTemplate('pampoboard://workspace/{workspaceId}/summary', { list: undefined }), { description: 'Markdown summary of a workspace', mimeType: 'text/markdown' }, async (uri, { workspaceId }) => {
    const board = await loadBoard(String(workspaceId), user);
    return { contents: [{ uri: uri.href, mimeType: 'text/markdown', text: computeSummary(board, board.scope.ws).markdown }] };
  });

  // ---- Prompts ----
  server.prompt('create-project-board', 'Scaffold a complete structured Pampo Board workspace.', { projectName: z.string(), goal: z.string() }, ({ projectName, goal }) => ({
    messages: [{ role: 'user', content: { type: 'text', text: `Crie um quadro completo no Pampo Board para "${projectName}" (objetivo: ${goal}). Use create_workspace e depois create_cards_batch para criar zonas, notas, checklists, tabela e conexões organizadas.` } }],
  }));

  server.prompt('summarize-board', 'Generate an executive report for a workspace.', { workspaceId: z.string() }, ({ workspaceId }) => ({
    messages: [{ role: 'user', content: { type: 'text', text: `Analise o workspace "${workspaceId}" usando get_board_summary e get_board e produza um relatório executivo com tarefas pendentes e próximos passos.` } }],
  }));

  return server;
}

// ---- Streamable HTTP Endpoint (/mcp) ----
router.post('/', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const user = await authenticateBearerToken(token).catch(() => null);

    if (!user) {
      return res.status(401).json({
        jsonrpc: '2.0',
        error: {
          code: -32001,
          message: 'Unauthorized. Send header "Authorization: Bearer pb_..." with a valid Pampo Board personal API token.',
        },
        id: req.body?.id ?? null,
      });
    }

    const server = createPampoMcpServer(user);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    res.on('close', () => {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });

    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('Erro no endpoint MCP:', err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal MCP server error' },
        id: req.body?.id ?? null,
      });
    }
  }
});

router.get('/', (req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed. Use POST /mcp with Streamable HTTP.' },
    id: null,
  });
});

router.delete('/', (req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed (stateless MCP server).' },
    id: null,
  });
});

export default router;
