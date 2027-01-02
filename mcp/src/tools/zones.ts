import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { PampoBoardClient } from '../client.js';
import { computeBoundingZone, generateId } from '../helpers.js';
import type { BoardCard, Zone } from '../types.js';

function jsonResult(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  };
}

export function registerZoneTools(server: McpServer, client: PampoBoardClient) {
  server.tool(
    'create_zone',
    'Create a bounding zone (frame) on a board. Optionally pass wrapCardIds to automatically compute the bounding box around those cards and assign them to the zone.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      title: z.string().min(1).describe('Zone title'),
      description: z.string().optional().default(''),
      color: z.string().optional().default('#8b5cf6').describe('Hex color (e.g. "#3b82f6", "#10b981", "#8b5cf6")'),
      x: z.number().optional(),
      y: z.number().optional(),
      width: z.number().optional(),
      height: z.number().optional(),
      parentBoardId: z.string().optional().default('root'),
      wrapCardIds: z
        .array(z.string())
        .optional()
        .describe('Optional card IDs to wrap automatically with padding and link via zoneId'),
      padding: z.number().optional().default(48).describe('Padding around wrapped cards in px'),
    },
    async ({
      workspaceId,
      title,
      description,
      color,
      x,
      y,
      width,
      height,
      parentBoardId,
      wrapCardIds,
      padding,
    }) => {
      const board = await client.getBoard(workspaceId);
      let bounds = {
        x: x ?? 40,
        y: y ?? 40,
        width: width ?? 640,
        height: height ?? 420,
      };

      const cardsToUpdate: BoardCard[] = [];
      const zoneId = generateId('zone');

      if (wrapCardIds && wrapCardIds.length > 0) {
        const matched = board.cards.filter((c) => wrapCardIds.includes(c.id));
        if (matched.length > 0) {
          const computed = computeBoundingZone(matched, padding);
          bounds = {
            x: x ?? computed.x,
            y: y ?? computed.y,
            width: width ?? computed.width,
            height: height ?? computed.height,
          };
          for (const c of matched) {
            cardsToUpdate.push({ ...c, zoneId });
          }
        }
      }

      const newZone: Zone = {
        id: zoneId,
        title,
        description,
        x: Math.round(bounds.x),
        y: Math.round(bounds.y),
        width: Math.round(bounds.width),
        height: Math.round(bounds.height),
        color,
        rootBoardId: workspaceId,
        parentBoardId,
      };

      const sync = await client.syncDelta(workspaceId, {
        zones: [newZone],
        cards: cardsToUpdate,
        deleted: { cards: [], connections: [], zones: [] },
      });

      return jsonResult({
        created: true,
        version: sync.version,
        zone: newZone,
        wrappedCards: cardsToUpdate.length,
      });
    }
  );

  server.tool(
    'update_zone',
    'Update a zone title, description, color, position, or dimensions. Optionally moves contained cards together when x/y changes.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      zoneId: z.string().min(1).describe('Zone ID'),
      title: z.string().optional(),
      description: z.string().optional(),
      color: z.string().optional(),
      x: z.number().optional(),
      y: z.number().optional(),
      width: z.number().optional(),
      height: z.number().optional(),
      moveContainedCards: z
        .boolean()
        .optional()
        .default(false)
        .describe('When moving x/y, also shift cards belonging to this zone by the same delta'),
    },
    async ({ workspaceId, zoneId, title, description, color, x, y, width, height, moveContainedCards }) => {
      const board = await client.getBoard(workspaceId);
      const existing = board.zones.find((z) => z.id === zoneId);
      if (!existing) throw new Error(`Zone "${zoneId}" not found.`);

      const nextX = x !== undefined ? Math.round(x) : existing.x;
      const nextY = y !== undefined ? Math.round(y) : existing.y;
      const dx = nextX - existing.x;
      const dy = nextY - existing.y;

      const updatedZone: Zone = {
        ...existing,
        ...(title !== undefined ? { title } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(color !== undefined ? { color } : {}),
        x: nextX,
        y: nextY,
        ...(width !== undefined ? { width: Math.round(width) } : {}),
        ...(height !== undefined ? { height: Math.round(height) } : {}),
      };

      const shiftedCards: BoardCard[] = [];
      if (moveContainedCards && (dx !== 0 || dy !== 0)) {
        for (const c of board.cards) {
          if (c.zoneId === zoneId) {
            shiftedCards.push({ ...c, x: c.x + dx, y: c.y + dy });
          }
        }
      }

      const sync = await client.syncDelta(workspaceId, {
        zones: [updatedZone],
        cards: shiftedCards,
        deleted: { cards: [], connections: [], zones: [] },
      });

      return jsonResult({
        updated: true,
        version: sync.version,
        zone: updatedZone,
        shiftedCards: shiftedCards.length,
      });
    }
  );

  server.tool(
    'delete_zones',
    'Delete one or more zones from a workspace (unlinks zoneId from any cards inside them, keeping the cards intact).',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      zoneIds: z.array(z.string().min(1)).min(1).describe('Zone IDs to delete'),
    },
    async ({ workspaceId, zoneIds }) => {
      const board = await client.getBoard(workspaceId);
      const zoneSet = new Set(zoneIds);
      const unlinkedCards = board.cards
        .filter((c) => c.zoneId && zoneSet.has(c.zoneId))
        .map((c) => ({ ...c, zoneId: null }));

      const sync = await client.syncDelta(workspaceId, {
        cards: unlinkedCards,
        deleted: { cards: [], connections: [], zones: zoneIds },
      });

      return jsonResult({
        deleted: true,
        version: sync.version,
        deletedZoneIds: zoneIds,
        unlinkedCards: unlinkedCards.length,
      });
    }
  );
}
