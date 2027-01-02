import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { PampoBoardClient } from '../client.js';
import { computeBoardSummary, extractCardSearchText } from '../helpers.js';

function jsonResult(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  };
}

export function registerBoardTools(server: McpServer, client: PampoBoardClient) {
  server.tool(
    'get_board',
    'Fetch the full board data (cards, connections, zones, syncVersion) for a workspace, with optional filters.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      parentBoardId: z
        .string()
        .optional()
        .describe('Filter by board level: "root" for main canvas, or a sub-board card ID'),
      type: z
        .enum(['note', 'sticky', 'text', 'checklist', 'live', 'media', 'link', 'table', 'column', 'board'])
        .optional()
        .describe('Filter cards by type'),
      status: z
        .enum(['backlog', 'in_progress', 'done', 'archived'])
        .optional()
        .describe('Filter cards by Kanban/trash status'),
      zoneId: z.string().optional().describe('Filter cards belonging to a specific zone ID'),
      includeArchived: z
        .boolean()
        .optional()
        .default(false)
        .describe('Whether to include archived (trashed) cards when status filter is not set'),
    },
    async ({ workspaceId, parentBoardId, type, status, zoneId, includeArchived }) => {
      const board = await client.getBoard(workspaceId);

      let cards = board.cards;
      let zones = board.zones;
      let connections = board.connections;

      if (parentBoardId) {
        cards = cards.filter((c) => (c.parentBoardId || 'root') === parentBoardId);
        zones = zones.filter((z) => (z.parentBoardId || 'root') === parentBoardId);
        connections = connections.filter((c) => (c.parentBoardId || 'root') === parentBoardId);
      }
      if (type) {
        cards = cards.filter((c) => c.type === type);
      }
      if (status) {
        cards = cards.filter((c) => (c.status || 'backlog') === status);
      } else if (!includeArchived) {
        cards = cards.filter((c) => c.status !== 'archived');
      }
      if (zoneId) {
        cards = cards.filter((c) => c.zoneId === zoneId);
      }

      return jsonResult({
        workspaceId,
        version: board.version,
        counts: {
          cards: cards.length,
          zones: zones.length,
          connections: connections.length,
        },
        cards,
        zones,
        connections,
      });
    }
  );

  server.tool(
    'get_board_version',
    'Get the lightweight syncVersion number of a workspace to check if anything changed.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
    },
    async ({ workspaceId }) => {
      const res = await client.getBoardVersion(workspaceId);
      return jsonResult({ workspaceId, ...res });
    }
  );

  server.tool(
    'get_board_summary',
    'Generate a structured executive summary of a workspace or sub-board: card counts by type/status, checklist completion metrics, zones, sub-boards, and pending tasks.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      parentBoardId: z
        .string()
        .optional()
        .describe('Optional sub-board ID (or "root") to scope the summary'),
    },
    async ({ workspaceId, parentBoardId }) => {
      const [board, workspaces] = await Promise.all([
        client.getBoard(workspaceId),
        client.listWorkspaces().catch(() => []),
      ]);
      const ws = workspaces.find((w) => w.id === workspaceId);
      const summary = computeBoardSummary(board, ws, parentBoardId);
      return jsonResult(summary);
    }
  );

  server.tool(
    'search_cards',
    'Full-text search across cards (titles, notes, checklists, stickies, text, tables, columns, links, tags) in a single workspace or across all workspaces.',
    {
      query: z.string().min(1).describe('Case-insensitive search text'),
      workspaceId: z
        .string()
        .optional()
        .describe('Optional workspace ID. If omitted, searches across all accessible workspaces.'),
      type: z
        .enum(['note', 'sticky', 'text', 'checklist', 'live', 'media', 'link', 'table', 'column', 'board'])
        .optional()
        .describe('Optional card type filter'),
      includeArchived: z.boolean().optional().default(false),
    },
    async ({ query, workspaceId, type, includeArchived }) => {
      const q = query.toLowerCase().trim();
      const targets: Array<{ id: string; title: string }> = workspaceId
        ? [{ id: workspaceId, title: workspaceId }]
        : (await client.listWorkspaces()).map((w) => ({ id: w.id, title: w.title }));

      const matches: Array<{
        workspaceId: string;
        workspaceTitle: string;
        card: unknown;
      }> = [];

      await Promise.all(
        targets.map(async (ws) => {
          const board = await client.getBoard(ws.id);
          for (const card of board.cards) {
            if (!includeArchived && card.status === 'archived') continue;
            if (type && card.type !== type) continue;
            if (extractCardSearchText(card).includes(q)) {
              matches.push({
                workspaceId: ws.id,
                workspaceTitle: ws.title,
                card,
              });
            }
          }
        })
      );

      return jsonResult({
        query,
        totalMatches: matches.length,
        matches,
      });
    }
  );

  server.tool(
    'get_card',
    'Get detailed information about a single card, including its incoming/outgoing connections, zone, and child cards if it is a sub-board.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      cardId: z.string().min(1).describe('Card ID'),
    },
    async ({ workspaceId, cardId }) => {
      const board = await client.getBoard(workspaceId);
      const card = board.cards.find((c) => c.id === cardId);
      if (!card) {
        throw new Error(`Card "${cardId}" not found in workspace "${workspaceId}".`);
      }

      const incomingConnections = board.connections.filter((c) => c.toCardId === cardId);
      const outgoingConnections = board.connections.filter((c) => c.fromCardId === cardId);
      const zone = card.zoneId ? board.zones.find((z) => z.id === card.zoneId) || null : null;
      const childCards =
        card.type === 'board'
          ? board.cards.filter((c) => c.parentBoardId === cardId && c.status !== 'archived')
          : undefined;

      return jsonResult({
        card,
        zone,
        incomingConnections,
        outgoingConnections,
        ...(childCards !== undefined ? { childCards } : {}),
      });
    }
  );

  server.tool(
    'get_shared_board',
    'Read any publicly shared Pampo Board using its shareToken or public workspace ID (does not require authentication).',
    {
      shareId: z.string().min(1).describe('Public shareToken or public workspace ID'),
    },
    async ({ shareId }) => {
      const res = await client.getSharedBoard(shareId);
      return jsonResult(res);
    }
  );
}
