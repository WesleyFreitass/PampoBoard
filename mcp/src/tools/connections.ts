import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { PampoBoardClient } from '../client.js';
import { generateId, inferBestPorts } from '../helpers.js';
import type { Connection } from '../types.js';

function jsonResult(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  };
}

const portEnum = z.enum(['top', 'right', 'bottom', 'left']);
const styleEnum = z.enum(['solid', 'dashed', 'pulse']);

export function registerConnectionTools(server: McpServer, client: PampoBoardClient) {
  server.tool(
    'create_connection',
    'Create a visual/logical connection (Bezier arrow) between two cards. Automatically infers optimal anchor ports if fromPort/toPort are omitted.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      fromCardId: z.string().min(1).describe('Source card ID'),
      toCardId: z.string().min(1).describe('Target card ID'),
      fromPort: portEnum.optional().describe('Source anchor port (auto-inferred if omitted)'),
      toPort: portEnum.optional().describe('Target anchor port (auto-inferred if omitted)'),
      fromItemId: z.string().optional().describe('Optional source item ID inside a column card'),
      toItemId: z.string().optional().describe('Optional target item ID inside a column card'),
      label: z.string().optional().default('').describe('Center tag label (e.g. "⚡ Dispara", "Depende de")'),
      style: styleEnum.optional().default('solid').describe('Line style: solid, dashed, or pulse'),
      color: z.string().optional().default('#a855f7').describe('Hex line color'),
      parentBoardId: z.string().optional().default('root'),
    },
    async ({
      workspaceId,
      fromCardId,
      toCardId,
      fromPort,
      toPort,
      fromItemId,
      toItemId,
      label,
      style,
      color,
      parentBoardId,
    }) => {
      const board = await client.getBoard(workspaceId);
      const fromCard = board.cards.find((c) => c.id === fromCardId);
      const toCard = board.cards.find((c) => c.id === toCardId);

      const best = inferBestPorts(fromCard, toCard);
      const newConn: Connection = {
        id: generateId('conn'),
        fromCardId,
        fromPort: fromPort || best.fromPort,
        ...(fromItemId ? { fromItemId } : {}),
        toCardId,
        toPort: toPort || best.toPort,
        ...(toItemId ? { toItemId } : {}),
        label,
        style,
        color,
        rootBoardId: workspaceId,
        parentBoardId: parentBoardId || fromCard?.parentBoardId || 'root',
      };

      const sync = await client.syncDelta(workspaceId, {
        connections: [newConn],
        deleted: { cards: [], connections: [], zones: [] },
      });

      return jsonResult({ created: true, version: sync.version, connection: newConn });
    }
  );

  server.tool(
    'update_connection',
    'Update an existing connection label, style, color, or anchor ports.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      connectionId: z.string().min(1).describe('Connection ID'),
      label: z.string().optional(),
      style: styleEnum.optional(),
      color: z.string().optional(),
      fromPort: portEnum.optional(),
      toPort: portEnum.optional(),
    },
    async ({ workspaceId, connectionId, label, style, color, fromPort, toPort }) => {
      const board = await client.getBoard(workspaceId);
      const existing = board.connections.find((c) => c.id === connectionId);
      if (!existing) throw new Error(`Connection "${connectionId}" not found.`);

      const updated: Connection = {
        ...existing,
        ...(label !== undefined ? { label } : {}),
        ...(style !== undefined ? { style } : {}),
        ...(color !== undefined ? { color } : {}),
        ...(fromPort !== undefined ? { fromPort } : {}),
        ...(toPort !== undefined ? { toPort } : {}),
      };

      const sync = await client.syncDelta(workspaceId, {
        connections: [updated],
        deleted: { cards: [], connections: [], zones: [] },
      });

      return jsonResult({ updated: true, version: sync.version, connection: updated });
    }
  );

  server.tool(
    'delete_connections',
    'Delete one or more connections from a workspace.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      connectionIds: z.array(z.string().min(1)).min(1).describe('Connection IDs to delete'),
    },
    async ({ workspaceId, connectionIds }) => {
      const sync = await client.syncDelta(workspaceId, {
        deleted: { cards: [], connections: connectionIds, zones: [] },
      });

      return jsonResult({
        deleted: true,
        version: sync.version,
        deletedConnectionIds: connectionIds,
      });
    }
  );
}
