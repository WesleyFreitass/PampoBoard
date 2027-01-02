import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { PampoBoardClient } from '../client.js';
import {
  buildCard,
  generateId,
  inferBestPorts,
  type CreateCardInput,
} from '../helpers.js';
import type { BoardCard, Connection, Zone } from '../types.js';

function jsonResult(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  };
}

const cardTypeEnum = z.enum([
  'note',
  'sticky',
  'text',
  'checklist',
  'live',
  'media',
  'link',
  'table',
  'column',
  'board',
]);

const cardColorEnum = z.enum([
  'default',
  'slate',
  'lavender',
  'emerald',
  'amber',
  'rose',
  'cyan',
]);

const cardStatusEnum = z.enum(['backlog', 'in_progress', 'done', 'archived']);
const portEnum = z.enum(['top', 'right', 'bottom', 'left']);

const checklistItemSchema = z.object({
  id: z.string().optional(),
  text: z.string(),
  completed: z.boolean().optional().default(false),
});

const cardInputSchema = z.object({
  id: z.string().optional().describe('Optional custom card ID (auto-generated if omitted)'),
  type: cardTypeEnum.describe('Card type'),
  title: z.string().optional().describe('Card title'),
  x: z.number().optional().describe('Canvas X coordinate (auto-placed if omitted)'),
  y: z.number().optional().describe('Canvas Y coordinate (auto-placed if omitted)'),
  width: z.number().optional().describe('Card width in px'),
  height: z.number().optional().describe('Card height in px'),
  color: cardColorEnum.optional().describe('Card theme color'),
  zIndex: z.number().optional(),
  status: cardStatusEnum.optional().describe('Kanban/trash status'),
  zoneId: z.string().nullable().optional().describe('Optional enclosing zone ID'),
  parentBoardId: z
    .string()
    .optional()
    .default('root')
    .describe('"root" for main board, or a sub-board card ID'),
  noteData: z
    .object({
      title: z.string().optional(),
      body: z.string().optional(),
      isCode: z.boolean().optional(),
      language: z.string().optional(),
      checklist: z.array(checklistItemSchema).optional(),
      codeSnippet: z.object({ code: z.string(), language: z.string() }).optional(),
      tags: z.array(z.string()).optional(),
    })
    .optional()
    .describe('Data for type="note"'),
  checklistData: z
    .object({
      title: z.string().optional(),
      items: z.array(checklistItemSchema),
    })
    .optional()
    .describe('Data for type="checklist"'),
  stickyData: z
    .object({
      text: z.string(),
      color: z
        .string()
        .optional()
        .describe('Sticky color: yellow, pink, mint, blue, lavender, peach, coral, lime, aqua, lilac, gold, tangerine, rose, indigo, white, charcoal'),
      fontSize: z.enum(['small', 'normal', 'large', 'xlarge']).optional(),
    })
    .optional()
    .describe('Data for type="sticky"'),
  textData: z
    .object({
      text: z.string(),
      fontSize: z.enum(['h1', 'h2', 'h3', 'body']).optional(),
      customFontSize: z.number().optional(),
      color: z.string().optional(),
    })
    .optional()
    .describe('Data for type="text"'),
  liveData: z
    .object({
      title: z.string().optional(),
      mode: z.enum(['counter', 'toggle', 'trigger', 'slider']).optional(),
      value: z.number().optional(),
      isActive: z.boolean().optional(),
      min: z.number().optional(),
      max: z.number().optional(),
      step: z.number().optional(),
      unit: z.string().optional(),
      status: z.enum(['idle', 'pulsing', 'active', 'success']).optional(),
      actionLog: z.array(z.string()).optional(),
    })
    .optional()
    .describe('Data for type="live"'),
  mediaData: z
    .object({
      title: z.string().optional(),
      mediaType: z.enum(['3d', 'audio', 'image']),
      modelGeometry: z.enum(['torus', 'dodecahedron', 'cube', 'knot', 'cylinder']).optional(),
      wireframe: z.boolean().optional(),
      modelColor: z.string().optional(),
      autoRotate: z.boolean().optional(),
      imageUrl: z.string().optional(),
      caption: z.string().optional(),
      fileSize: z.string().optional(),
    })
    .optional()
    .describe('Data for type="media"'),
  linkData: z
    .object({
      url: z.string(),
      title: z.string().optional(),
      description: z.string().optional(),
      favicon: z.string().optional(),
      coverImage: z.string().optional(),
      status: z.enum(['online', 'degraded', 'offline', 'checking']).optional(),
      latencyMs: z.number().optional(),
      sslSecure: z.boolean().optional(),
    })
    .optional()
    .describe('Data for type="link"'),
  tableData: z
    .object({
      title: z.string().optional(),
      columns: z.array(
        z.object({
          id: z.string().optional(),
          header: z.string(),
          type: z.enum(['text', 'number', 'status', 'checkbox']).optional(),
          width: z.number().optional(),
        })
      ),
      rows: z
        .array(
          z.object({
            id: z.string().optional(),
            cells: z.record(z.union([z.string(), z.number(), z.boolean()])),
          })
        )
        .optional(),
    })
    .optional()
    .describe('Data for type="table"'),
  columnData: z
    .object({
      title: z.string().optional(),
      items: z.array(
        z.object({
          id: z.string().optional(),
          type: z.enum(['note', 'checklist', 'table', 'link', 'task', 'media']).optional(),
          title: z.string().optional(),
          text: z.string().optional(),
          done: z.boolean().optional(),
          body: z.string().optional(),
          tag: z.string().optional(),
        })
      ),
    })
    .optional()
    .describe('Data for type="column"'),
  boardData: z
    .object({
      title: z.string().optional(),
      description: z.string().optional(),
      itemCount: z.number().optional(),
      coverColor: z.string().optional(),
      icon: z.string().optional(),
      tags: z.array(z.string()).optional(),
    })
    .optional()
    .describe('Data for type="board" (nested sub-board)'),
});

export function registerCardTools(server: McpServer, client: PampoBoardClient) {
  // 1. Create single card
  server.tool(
    'create_card',
    'Create a new card on a Pampo Board workspace. Supports all 10 card types (note, sticky, text, checklist, live, media, link, table, column, board) with automatic non-overlapping placement when x/y are omitted.',
    {
      workspaceId: z.string().min(1).describe('Target workspace ID'),
      card: cardInputSchema.describe('Card specification'),
    },
    async ({ workspaceId, card: input }) => {
      const board = await client.getBoard(workspaceId);
      const newCard = buildCard(input as CreateCardInput, workspaceId, board.cards);

      const sync = await client.syncDelta(workspaceId, {
        cards: [newCard],
        deleted: { cards: [], connections: [], zones: [] },
      });

      return jsonResult({ created: true, version: sync.version, card: newCard });
    }
  );

  // 2. Batch create cards, zones, and connections atomically
  server.tool(
    'create_cards_batch',
    'Atomically create multiple cards, zones, and connections in a single delta sync. Ideal for scaffolding entire project boards, roadmaps, mind maps, or architecture diagrams in one call.',
    {
      workspaceId: z.string().min(1).describe('Target workspace ID'),
      cards: z.array(cardInputSchema).optional().default([]).describe('Cards to create'),
      zones: z
        .array(
          z.object({
            id: z.string().optional(),
            title: z.string(),
            description: z.string().optional(),
            x: z.number(),
            y: z.number(),
            width: z.number().optional().default(640),
            height: z.number().optional().default(420),
            color: z.string().optional().default('#8b5cf6'),
            parentBoardId: z.string().optional().default('root'),
          })
        )
        .optional()
        .default([])
        .describe('Optional zones to create'),
      connections: z
        .array(
          z.object({
            id: z.string().optional(),
            fromCardId: z.string(),
            fromPort: portEnum.optional(),
            fromItemId: z.string().optional(),
            toCardId: z.string(),
            toPort: portEnum.optional(),
            toItemId: z.string().optional(),
            label: z.string().optional(),
            style: z.enum(['solid', 'dashed', 'pulse']).optional().default('solid'),
            color: z.string().optional().default('#a855f7'),
            parentBoardId: z.string().optional().default('root'),
          })
        )
        .optional()
        .default([])
        .describe('Optional connections between cards (can reference custom IDs from this batch)'),
    },
    async ({ workspaceId, cards: cardInputs, zones: zoneInputs, connections: connInputs }) => {
      const board = await client.getBoard(workspaceId);
      const runningCards: BoardCard[] = [...board.cards];
      const createdCards: BoardCard[] = [];

      for (const ci of cardInputs) {
        const built = buildCard(ci as CreateCardInput, workspaceId, runningCards);
        runningCards.push(built);
        createdCards.push(built);
      }

      const createdZones: Zone[] = zoneInputs.map((zIn) => ({
        id: zIn.id || generateId('zone'),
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

      const cardMap = new Map(runningCards.map((c) => [c.id, c]));
      const createdConnections: Connection[] = connInputs.map((cIn) => {
        const best = inferBestPorts(cardMap.get(cIn.fromCardId), cardMap.get(cIn.toCardId));
        return {
          id: cIn.id || generateId('conn'),
          fromCardId: cIn.fromCardId,
          fromPort: cIn.fromPort || best.fromPort,
          ...(cIn.fromItemId ? { fromItemId: cIn.fromItemId } : {}),
          toCardId: cIn.toCardId,
          toPort: cIn.toPort || best.toPort,
          ...(cIn.toItemId ? { toItemId: cIn.toItemId } : {}),
          label: cIn.label || '',
          style: cIn.style || 'solid',
          color: cIn.color || '#a855f7',
          rootBoardId: workspaceId,
          parentBoardId: cIn.parentBoardId || 'root',
        };
      });

      const sync = await client.syncDelta(workspaceId, {
        cards: createdCards,
        zones: createdZones,
        connections: createdConnections,
        deleted: { cards: [], connections: [], zones: [] },
      });

      return jsonResult({
        created: true,
        version: sync.version,
        counts: {
          cards: createdCards.length,
          zones: createdZones.length,
          connections: createdConnections.length,
        },
        cards: createdCards,
        zones: createdZones,
        connections: createdConnections,
      });
    }
  );

  // 3. Update card (partial merge)
  server.tool(
    'update_card',
    'Partially update an existing card (title, position, size, color, status, zoneId, parentBoardId, or type-specific *Data fields). Merges cleanly without losing unspecified fields.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      cardId: z.string().min(1).describe('Card ID to update'),
      updates: z
        .object({
          title: z.string().optional(),
          x: z.number().optional(),
          y: z.number().optional(),
          width: z.number().optional(),
          height: z.number().optional(),
          color: cardColorEnum.optional(),
          zIndex: z.number().optional(),
          status: cardStatusEnum.optional(),
          zoneId: z.string().nullable().optional(),
          parentBoardId: z.string().optional(),
          noteData: z.record(z.unknown()).optional(),
          checklistData: z.record(z.unknown()).optional(),
          stickyData: z.record(z.unknown()).optional(),
          textData: z.record(z.unknown()).optional(),
          liveData: z.record(z.unknown()).optional(),
          mediaData: z.record(z.unknown()).optional(),
          linkData: z.record(z.unknown()).optional(),
          tableData: z.record(z.unknown()).optional(),
          columnData: z.record(z.unknown()).optional(),
          boardData: z.record(z.unknown()).optional(),
        })
        .describe('Fields to update'),
    },
    async ({ workspaceId, cardId, updates }) => {
      const board = await client.getBoard(workspaceId);
      const existing = board.cards.find((c) => c.id === cardId);
      if (!existing) {
        throw new Error(`Card "${cardId}" not found in workspace "${workspaceId}".`);
      }

      const dataKeys = [
        'noteData',
        'checklistData',
        'stickyData',
        'textData',
        'liveData',
        'mediaData',
        'linkData',
        'tableData',
        'columnData',
        'boardData',
      ] as const;

      const updated: BoardCard = {
        ...existing,
        ...(updates.title !== undefined ? { title: updates.title } : {}),
        ...(updates.x !== undefined ? { x: Math.round(updates.x) } : {}),
        ...(updates.y !== undefined ? { y: Math.round(updates.y) } : {}),
        ...(updates.width !== undefined ? { width: Math.round(updates.width) } : {}),
        ...(updates.height !== undefined ? { height: Math.round(updates.height) } : {}),
        ...(updates.color !== undefined ? { color: updates.color } : {}),
        ...(updates.zIndex !== undefined ? { zIndex: updates.zIndex } : {}),
        ...(updates.status !== undefined ? { status: updates.status } : {}),
        ...(updates.zoneId !== undefined ? { zoneId: updates.zoneId } : {}),
        ...(updates.parentBoardId !== undefined ? { parentBoardId: updates.parentBoardId } : {}),
      };

      for (const key of dataKeys) {
        if (updates[key] !== undefined) {
          const prev = (existing[key] as Record<string, unknown> | null | undefined) || {};
          (updated as unknown as Record<string, unknown>)[key] = {
            ...prev,
            ...updates[key],
          };
        }
      }

      const sync = await client.syncDelta(workspaceId, {
        cards: [updated],
        deleted: { cards: [], connections: [], zones: [] },
      });

      return jsonResult({ updated: true, version: sync.version, card: updated });
    }
  );

  // 4. Delete cards
  server.tool(
    'delete_cards',
    'Delete one or more cards from a workspace. Optionally cleans up attached connections and recursively deletes child cards inside deleted sub-boards.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      cardIds: z.array(z.string().min(1)).min(1).describe('Card IDs to delete'),
      deleteConnections: z
        .boolean()
        .optional()
        .default(true)
        .describe('Also delete connections attached to the deleted cards'),
      recursiveSubBoards: z
        .boolean()
        .optional()
        .default(false)
        .describe('If any deleted card is a sub-board, also delete all cards/zones/connections inside it'),
    },
    async ({ workspaceId, cardIds, deleteConnections, recursiveSubBoards }) => {
      const board = await client.getBoard(workspaceId);
      const cardIdSet = new Set(cardIds);
      const zoneIdsToDelete = new Set<string>();

      if (recursiveSubBoards) {
        let added = true;
        while (added) {
          added = false;
          for (const c of board.cards) {
            if (c.parentBoardId && cardIdSet.has(c.parentBoardId) && !cardIdSet.has(c.id)) {
              cardIdSet.add(c.id);
              added = true;
            }
          }
        }
        for (const z of board.zones) {
          if (z.parentBoardId && cardIdSet.has(z.parentBoardId)) {
            zoneIdsToDelete.add(z.id);
          }
        }
      }

      const connIdsToDelete = deleteConnections
        ? board.connections
            .filter(
              (conn) =>
                cardIdSet.has(conn.fromCardId) ||
                cardIdSet.has(conn.toCardId) ||
                (conn.parentBoardId && cardIdSet.has(conn.parentBoardId))
            )
            .map((conn) => conn.id)
        : [];

      const sync = await client.syncDelta(workspaceId, {
        deleted: {
          cards: Array.from(cardIdSet),
          connections: connIdsToDelete,
          zones: Array.from(zoneIdsToDelete),
        },
      });

      return jsonResult({
        deleted: true,
        version: sync.version,
        deletedCardIds: Array.from(cardIdSet),
        deletedConnectionIds: connIdsToDelete,
        deletedZoneIds: Array.from(zoneIdsToDelete),
      });
    }
  );

  // 5. Move / Reposition cards
  server.tool(
    'move_cards',
    'Reposition one or more cards (set absolute x/y or delta dx/dy), or move them into a zone or sub-board.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      moves: z
        .array(
          z.object({
            cardId: z.string().min(1),
            x: z.number().optional(),
            y: z.number().optional(),
            dx: z.number().optional().describe('Relative X offset to add'),
            dy: z.number().optional().describe('Relative Y offset to add'),
            zoneId: z.string().nullable().optional(),
            parentBoardId: z.string().optional(),
          })
        )
        .min(1),
    },
    async ({ workspaceId, moves }) => {
      const board = await client.getBoard(workspaceId);
      const cardMap = new Map(board.cards.map((c) => [c.id, c]));
      const updatedCards: BoardCard[] = [];

      for (const m of moves) {
        const card = cardMap.get(m.cardId);
        if (!card) throw new Error(`Card "${m.cardId}" not found.`);
        const next: BoardCard = {
          ...card,
          x: m.x !== undefined ? Math.round(m.x) : Math.round(card.x + (m.dx || 0)),
          y: m.y !== undefined ? Math.round(m.y) : Math.round(card.y + (m.dy || 0)),
          ...(m.zoneId !== undefined ? { zoneId: m.zoneId } : {}),
          ...(m.parentBoardId !== undefined ? { parentBoardId: m.parentBoardId } : {}),
        };
        updatedCards.push(next);
      }

      const sync = await client.syncDelta(workspaceId, {
        cards: updatedCards,
        deleted: { cards: [], connections: [], zones: [] },
      });

      return jsonResult({ moved: updatedCards.length, version: sync.version, cards: updatedCards });
    }
  );

  // 6. Duplicate card
  server.tool(
    'duplicate_card',
    'Clone an existing card on the board with a slight coordinate offset.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      cardId: z.string().min(1).describe('Source card ID'),
      offsetX: z.number().optional().default(40),
      offsetY: z.number().optional().default(40),
      newTitle: z.string().optional(),
    },
    async ({ workspaceId, cardId, offsetX, offsetY, newTitle }) => {
      const board = await client.getBoard(workspaceId);
      const source = board.cards.find((c) => c.id === cardId);
      if (!source) throw new Error(`Card "${cardId}" not found.`);

      const cloned: BoardCard = {
        ...JSON.parse(JSON.stringify(source)),
        id: generateId(`card-${source.type}`),
        title: newTitle || `${source.title} (Cópia)`,
        x: Math.round(source.x + offsetX),
        y: Math.round(source.y + offsetY),
      };

      const sync = await client.syncDelta(workspaceId, {
        cards: [cloned],
        deleted: { cards: [], connections: [], zones: [] },
      });

      return jsonResult({ duplicated: true, version: sync.version, card: cloned });
    }
  );

  // 7. Toggle / add / remove checklist items
  server.tool(
    'toggle_checklist_item',
    'Toggle, add, or remove checklist items on a "checklist" or "note" card without rewriting the whole card.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      cardId: z.string().min(1).describe('Checklist or Note card ID'),
      action: z.enum(['toggle', 'set', 'add', 'remove']).describe('Action to perform'),
      itemId: z.string().optional().describe('Target item ID (for toggle, set, remove)'),
      text: z.string().optional().describe('Item text (for add, or fallback match if itemId omitted)'),
      completed: z.boolean().optional().describe('Explicit completed state (for set or add)'),
    },
    async ({ workspaceId, cardId, action, itemId, text, completed }) => {
      const board = await client.getBoard(workspaceId);
      const card = board.cards.find((c) => c.id === cardId);
      if (!card) throw new Error(`Card "${cardId}" not found.`);
      if (card.type !== 'checklist' && card.type !== 'note') {
        throw new Error(`Card "${cardId}" is type "${card.type}"; expected "checklist" or "note".`);
      }

      const items =
        card.type === 'checklist'
          ? [...(card.checklistData?.items || [])]
          : [...(card.noteData?.checklist || [])];

      if (action === 'add') {
        if (!text) throw new Error('"text" is required for action="add".');
        items.push({ id: generateId('chk'), text, completed: Boolean(completed) });
      } else {
        const idx = items.findIndex(
          (i) => (itemId && i.id === itemId) || (!itemId && text && i.text.toLowerCase() === text.toLowerCase())
        );
        if (idx === -1) throw new Error('Checklist item not found.');

        if (action === 'remove') {
          items.splice(idx, 1);
        } else if (action === 'toggle') {
          items[idx] = { ...items[idx], completed: !items[idx].completed };
        } else if (action === 'set') {
          items[idx] = { ...items[idx], completed: Boolean(completed) };
        }
      }

      const updated: BoardCard =
        card.type === 'checklist'
          ? { ...card, checklistData: { title: card.checklistData?.title || card.title, items } }
          : {
              ...card,
              noteData: {
                title: card.noteData?.title || card.title,
                body: card.noteData?.body || '',
                ...card.noteData,
                checklist: items,
              },
            };

      const sync = await client.syncDelta(workspaceId, {
        cards: [updated],
        deleted: { cards: [], connections: [], zones: [] },
      });

      return jsonResult({ updated: true, version: sync.version, items });
    }
  );

  // 8. Update table card
  server.tool(
    'update_table_card',
    'Add/update/delete rows or add/delete columns on a "table" card cleanly.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      cardId: z.string().min(1).describe('Table card ID'),
      action: z
        .enum(['add_row', 'update_row', 'delete_row', 'add_column', 'delete_column'])
        .describe('Table mutation to perform'),
      rowId: z.string().optional().describe('Row ID (for update_row, delete_row)'),
      cells: z
        .record(z.union([z.string(), z.number(), z.boolean()]))
        .optional()
        .describe('Map of columnId -> cell value (for add_row, update_row)'),
      column: z
        .object({
          id: z.string().optional(),
          header: z.string(),
          type: z.enum(['text', 'number', 'status', 'checkbox']).optional().default('text'),
          width: z.number().optional().default(140),
        })
        .optional()
        .describe('Column definition (for add_column)'),
      columnId: z.string().optional().describe('Column ID (for delete_column)'),
    },
    async ({ workspaceId, cardId, action, rowId, cells, column, columnId }) => {
      const board = await client.getBoard(workspaceId);
      const card = board.cards.find((c) => c.id === cardId);
      if (!card) throw new Error(`Card "${cardId}" not found.`);
      if (card.type !== 'table' || !card.tableData) {
        throw new Error(`Card "${cardId}" is not a table card.`);
      }

      const columns = [...card.tableData.columns];
      const rows = [...card.tableData.rows];

      if (action === 'add_row') {
        rows.push({ id: rowId || generateId('row'), cells: cells || {} });
      } else if (action === 'update_row') {
        const idx = rows.findIndex((r) => r.id === rowId);
        if (idx === -1) throw new Error(`Row "${rowId}" not found.`);
        rows[idx] = { ...rows[idx], cells: { ...rows[idx].cells, ...(cells || {}) } };
      } else if (action === 'delete_row') {
        const idx = rows.findIndex((r) => r.id === rowId);
        if (idx === -1) throw new Error(`Row "${rowId}" not found.`);
        rows.splice(idx, 1);
      } else if (action === 'add_column') {
        if (!column) throw new Error('"column" is required for action="add_column".');
        columns.push({
          id: column.id || generateId('col'),
          header: column.header,
          type: column.type || 'text',
          width: column.width || 140,
        });
      } else if (action === 'delete_column') {
        if (!columnId) throw new Error('"columnId" is required for action="delete_column".');
        const idx = columns.findIndex((c) => c.id === columnId);
        if (idx === -1) throw new Error(`Column "${columnId}" not found.`);
        columns.splice(idx, 1);
        for (const r of rows) {
          delete r.cells[columnId];
        }
      }

      const updated: BoardCard = {
        ...card,
        tableData: { ...card.tableData, columns, rows },
      };

      const sync = await client.syncDelta(workspaceId, {
        cards: [updated],
        deleted: { cards: [], connections: [], zones: [] },
      });

      return jsonResult({ updated: true, version: sync.version, tableData: updated.tableData });
    }
  );

  // 9. Update column (Milanote stack) card
  server.tool(
    'update_column_card',
    'Add, update, toggle, or remove items inside a "column" (stack) card.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      cardId: z.string().min(1).describe('Column card ID'),
      action: z.enum(['add_item', 'update_item', 'toggle_item', 'remove_item']),
      itemId: z.string().optional().describe('Item ID (for update_item, toggle_item, remove_item)'),
      item: z
        .object({
          type: z.enum(['note', 'checklist', 'table', 'link', 'task', 'media']).optional(),
          title: z.string().optional(),
          text: z.string().optional(),
          done: z.boolean().optional(),
          body: z.string().optional(),
          tag: z.string().optional(),
        })
        .optional()
        .describe('Item data (for add_item, update_item)'),
    },
    async ({ workspaceId, cardId, action, itemId, item }) => {
      const board = await client.getBoard(workspaceId);
      const card = board.cards.find((c) => c.id === cardId);
      if (!card) throw new Error(`Card "${cardId}" not found.`);
      if (card.type !== 'column') {
        throw new Error(`Card "${cardId}" is not a column card.`);
      }

      const items = [...(card.columnData?.items || [])];

      if (action === 'add_item') {
        if (!item) throw new Error('"item" is required for action="add_item".');
        items.push({ id: generateId('item'), ...item });
      } else {
        const idx = items.findIndex((i) => i.id === itemId);
        if (idx === -1) throw new Error(`Column item "${itemId}" not found.`);
        if (action === 'remove_item') {
          items.splice(idx, 1);
        } else if (action === 'toggle_item') {
          items[idx] = { ...items[idx], done: !items[idx].done };
        } else if (action === 'update_item') {
          items[idx] = { ...items[idx], ...(item || {}) };
        }
      }

      const updated: BoardCard = {
        ...card,
        columnData: { title: card.columnData?.title || card.title, items },
      };

      const sync = await client.syncDelta(workspaceId, {
        cards: [updated],
        deleted: { cards: [], connections: [], zones: [] },
      });

      return jsonResult({ updated: true, version: sync.version, columnData: updated.columnData });
    }
  );

  // 10. Trigger live card
  server.tool(
    'trigger_live_card',
    'Trigger or update a "live" card (increment counter, toggle active state, set slider value, and append a telemetry log entry).',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      cardId: z.string().min(1).describe('Live card ID'),
      value: z.number().optional().describe('Explicit numeric value (for slider/counter)'),
      isActive: z.boolean().optional().describe('Explicit active state (for toggle)'),
      logMessage: z.string().optional().describe('Custom message to append to actionLog'),
    },
    async ({ workspaceId, cardId, value, isActive, logMessage }) => {
      const board = await client.getBoard(workspaceId);
      const card = board.cards.find((c) => c.id === cardId);
      if (!card) throw new Error(`Card "${cardId}" not found.`);
      if (card.type !== 'live' || !card.liveData) {
        throw new Error(`Card "${cardId}" is not a live card.`);
      }

      const ld = card.liveData;
      const nextValue =
        value !== undefined
          ? value
          : ld.mode === 'counter'
            ? ld.value + (ld.step || 1)
            : ld.value;
      const nextActive =
        isActive !== undefined
          ? isActive
          : ld.mode === 'toggle'
            ? !ld.isActive
            : ld.isActive;

      const timestamp = new Date().toLocaleTimeString('pt-BR');
      const entry = logMessage || `[${timestamp}] Pulso via MCP (val=${nextValue})`;
      const nextLog = [entry, ...(ld.actionLog || [])].slice(0, 10);

      const updated: BoardCard = {
        ...card,
        liveData: {
          ...ld,
          value: nextValue,
          isActive: nextActive,
          status: 'success',
          lastFiredAt: Date.now(),
          actionLog: nextLog,
        },
      };

      const sync = await client.syncDelta(workspaceId, {
        cards: [updated],
        deleted: { cards: [], connections: [], zones: [] },
      });

      return jsonResult({ triggered: true, version: sync.version, liveData: updated.liveData });
    }
  );

  // 11. Auto-layout cards
  server.tool(
    'auto_layout_cards',
    'Automatically arrange cards in a clean grid, horizontal row, or vertical column with uniform spacing.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      cardIds: z
        .array(z.string())
        .optional()
        .describe('Specific card IDs to arrange. If omitted, arranges all active cards on parentBoardId.'),
      parentBoardId: z.string().optional().default('root'),
      layout: z.enum(['grid', 'row', 'column']).optional().default('grid'),
      columns: z.number().int().min(1).max(12).optional().default(3).describe('Columns for grid layout'),
      startX: z.number().optional().default(80),
      startY: z.number().optional().default(80),
      gapX: z.number().optional().default(48),
      gapY: z.number().optional().default(48),
    },
    async ({ workspaceId, cardIds, parentBoardId, layout, columns, startX, startY, gapX, gapY }) => {
      const board = await client.getBoard(workspaceId);
      const targets = cardIds?.length
        ? board.cards.filter((c) => cardIds.includes(c.id))
        : board.cards.filter(
            (c) => (c.parentBoardId || 'root') === parentBoardId && c.status !== 'archived'
          );

      if (targets.length === 0) {
        return jsonResult({ arranged: 0, message: 'No matching cards to arrange.' });
      }

      const maxW = Math.max(...targets.map((c) => c.width || 320));
      const maxH = Math.max(...targets.map((c) => c.height || 300));

      const updatedCards: BoardCard[] = targets.map((c, idx) => {
        let x = startX;
        let y = startY;
        if (layout === 'row') {
          x = startX + idx * (maxW + gapX);
          y = startY;
        } else if (layout === 'column') {
          x = startX;
          y = startY + idx * (maxH + gapY);
        } else {
          const col = idx % columns;
          const row = Math.floor(idx / columns);
          x = startX + col * (maxW + gapX);
          y = startY + row * (maxH + gapY);
        }
        return { ...c, x: Math.round(x), y: Math.round(y) };
      });

      const sync = await client.syncDelta(workspaceId, {
        cards: updatedCards,
        deleted: { cards: [], connections: [], zones: [] },
      });

      return jsonResult({
        arranged: updatedCards.length,
        layout,
        version: sync.version,
        positions: updatedCards.map((c) => ({ id: c.id, title: c.title, x: c.x, y: c.y })),
      });
    }
  );
}
