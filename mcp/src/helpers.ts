import crypto from 'crypto';
import type {
  BoardCard,
  BoardData,
  CardColor,
  CardStatus,
  CardType,
  PortPosition,
  WorkspaceSummary,
  Zone,
} from './types.js';

export function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

export const CARD_DEFAULTS: Record<
  CardType,
  { width: number; height: number; color: CardColor; status: CardStatus }
> = {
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

/**
 * Finds a clean non-overlapping (x, y) position on the given board level.
 */
export function findOpenPosition(
  existingCards: BoardCard[],
  parentBoardId: string = 'root',
  width: number = 320,
  height: number = 300
): { x: number; y: number } {
  const siblings = existingCards.filter(
    (c) => (c.parentBoardId || 'root') === parentBoardId && c.status !== 'archived'
  );
  if (siblings.length === 0) {
    return { x: 80, y: 80 };
  }

  const gap = 48;
  const maxCols = 4;
  const colWidth = Math.max(width, 360) + gap;
  const rowHeight = Math.max(height, 320) + gap;

  for (let row = 0; row < 50; row++) {
    for (let col = 0; col < maxCols; col++) {
      const candidateX = 80 + col * colWidth;
      const candidateY = 80 + row * rowHeight;
      const overlaps = siblings.some((c) => {
        const cw = c.width || 320;
        const ch = c.height || 300;
        return (
          candidateX < c.x + cw + 24 &&
          candidateX + width + 24 > c.x &&
          candidateY < c.y + ch + 24 &&
          candidateY + height + 24 > c.y
        );
      });
      if (!overlaps) {
        return { x: Math.round(candidateX), y: Math.round(candidateY) };
      }
    }
  }

  const maxY = Math.max(...siblings.map((c) => c.y + (c.height || 300)));
  return { x: 80, y: Math.round(maxY + gap) };
}

export interface CreateCardInput {
  id?: string;
  type: CardType;
  title?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  color?: CardColor;
  zIndex?: number;
  status?: CardStatus;
  zoneId?: string | null;
  parentBoardId?: string;
  noteData?: BoardCard['noteData'];
  checklistData?: BoardCard['checklistData'];
  stickyData?: BoardCard['stickyData'];
  textData?: BoardCard['textData'];
  liveData?: BoardCard['liveData'];
  mediaData?: BoardCard['mediaData'];
  linkData?: BoardCard['linkData'];
  tableData?: BoardCard['tableData'];
  columnData?: BoardCard['columnData'];
  boardData?: BoardCard['boardData'];
}

export function buildCard(
  input: CreateCardInput,
  workspaceId: string,
  existingCards: BoardCard[]
): BoardCard {
  const defaults = CARD_DEFAULTS[input.type];
  const width = input.width ?? defaults.width;
  const height = input.height ?? defaults.height;
  const parentBoardId = input.parentBoardId || 'root';
  const pos =
    input.x !== undefined && input.y !== undefined
      ? { x: Math.round(input.x), y: Math.round(input.y) }
      : findOpenPosition(existingCards, parentBoardId, width, height);

  const title = input.title || getDefaultTitle(input.type);
  const card: BoardCard = {
    id: input.id || generateId(`card-${input.type}`),
    type: input.type,
    title,
    x: pos.x,
    y: pos.y,
    width,
    height,
    color: input.color || defaults.color,
    zIndex: input.zIndex ?? 20,
    status: input.status || defaults.status,
    zoneId: input.zoneId ?? null,
    rootBoardId: workspaceId,
    parentBoardId,
  };

  // Populate type-specific data with clean defaults
  switch (input.type) {
    case 'note':
      card.noteData = {
        title: input.noteData?.title || title,
        body: input.noteData?.body || '',
        checklist: (input.noteData?.checklist || []).map((item, idx) => ({
          id: item.id || generateId(`chk-${idx}`),
          text: item.text,
          completed: Boolean(item.completed),
        })),
        tags: input.noteData?.tags || [],
        ...(input.noteData?.codeSnippet ? { codeSnippet: input.noteData.codeSnippet } : {}),
        ...(input.noteData?.isCode !== undefined ? { isCode: input.noteData.isCode } : {}),
        ...(input.noteData?.language ? { language: input.noteData.language } : {}),
      };
      break;

    case 'checklist':
      card.checklistData = {
        title: input.checklistData?.title || title,
        items: (input.checklistData?.items || []).map((item, idx) => ({
          id: item.id || generateId(`chk-${idx}`),
          text: item.text,
          completed: Boolean(item.completed),
        })),
      };
      break;

    case 'sticky':
      card.stickyData = {
        text: input.stickyData?.text ?? title,
        color: input.stickyData?.color || 'yellow',
        fontSize: input.stickyData?.fontSize || 'normal',
      };
      break;

    case 'text':
      card.textData = {
        text: input.textData?.text ?? title,
        fontSize: input.textData?.fontSize || 'h1',
        ...(input.textData?.customFontSize ? { customFontSize: input.textData.customFontSize } : {}),
        color: input.textData?.color || '#f8fafc',
      };
      break;

    case 'table':
      card.tableData = {
        title: input.tableData?.title || title,
        columns:
          input.tableData?.columns?.length
            ? input.tableData.columns.map((col, idx) => ({
                id: col.id || `col-${idx + 1}`,
                header: col.header,
                type: col.type || 'text',
                width: col.width || 140,
              }))
            : [
                { id: 'col-1', header: 'Coluna 1', type: 'text', width: 160 },
                { id: 'col-2', header: 'Coluna 2', type: 'text', width: 160 },
              ],
        rows: (input.tableData?.rows || []).map((row, idx) => ({
          id: row.id || `row-${idx + 1}`,
          cells: row.cells || {},
        })),
      };
      break;

    case 'column':
      card.columnData = {
        title: input.columnData?.title || title,
        items: (input.columnData?.items || []).map((item, idx) => ({
          ...item,
          id: item.id || generateId(`item-${idx}`),
        })),
      };
      break;

    case 'board':
      card.boardData = {
        title: input.boardData?.title || title,
        description: input.boardData?.description || '',
        itemCount: input.boardData?.itemCount ?? 0,
        coverColor: input.boardData?.coverColor || '#3b82f6',
        icon: input.boardData?.icon || 'emblem',
        tags: input.boardData?.tags || [],
      };
      break;

    case 'media':
      card.mediaData = {
        title: input.mediaData?.title || title,
        mediaType: input.mediaData?.mediaType || 'image',
        ...(input.mediaData || {}),
      };
      break;

    case 'link':
      card.linkData = {
        url: input.linkData?.url || '',
        title: input.linkData?.title || title,
        description: input.linkData?.description || '',
        status: input.linkData?.status || 'online',
        latencyMs: input.linkData?.latencyMs ?? 0,
        lastChecked: input.linkData?.lastChecked || new Date().toISOString(),
        sslSecure: input.linkData?.sslSecure ?? (input.linkData?.url?.startsWith('https://') ?? true),
        ...(input.linkData?.favicon ? { favicon: input.linkData.favicon } : {}),
        ...(input.linkData?.coverImage ? { coverImage: input.linkData.coverImage } : {}),
      };
      break;

    case 'live':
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
      break;
  }

  return card;
}

function getDefaultTitle(type: CardType): string {
  const titles: Record<CardType, string> = {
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
  return titles[type];
}

/**
 * Picks optimal connection ports based on relative positions of two cards.
 */
export function inferBestPorts(
  fromCard?: BoardCard,
  toCard?: BoardCard
): { fromPort: PortPosition; toPort: PortPosition } {
  if (!fromCard || !toCard) {
    return { fromPort: 'right', toPort: 'left' };
  }
  const fromCx = fromCard.x + (fromCard.width || 320) / 2;
  const fromCy = fromCard.y + (fromCard.height || 300) / 2;
  const toCx = toCard.x + (toCard.width || 320) / 2;
  const toCy = toCard.y + (toCard.height || 300) / 2;

  const dx = toCx - fromCx;
  const dy = toCy - fromCy;

  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { fromPort: 'right', toPort: 'left' }
      : { fromPort: 'left', toPort: 'right' };
  } else {
    return dy >= 0
      ? { fromPort: 'bottom', toPort: 'top' }
      : { fromPort: 'top', toPort: 'bottom' };
  }
}

export function extractCardSearchText(card: BoardCard): string {
  const parts: string[] = [card.title || '', card.type, card.status || ''];
  if (card.noteData) {
    parts.push(card.noteData.title || '', card.noteData.body || '');
    if (card.noteData.tags) parts.push(...card.noteData.tags);
    if (card.noteData.checklist) parts.push(...card.noteData.checklist.map((i) => i.text));
    if (card.noteData.codeSnippet) parts.push(card.noteData.codeSnippet.code || '');
  }
  if (card.checklistData) {
    parts.push(card.checklistData.title || '');
    parts.push(...card.checklistData.items.map((i) => i.text));
  }
  if (card.stickyData) parts.push(card.stickyData.text || '');
  if (card.textData) parts.push(card.textData.text || '');
  if (card.linkData) {
    parts.push(card.linkData.title || '', card.linkData.url || '', card.linkData.description || '');
  }
  if (card.mediaData) {
    parts.push(card.mediaData.title || '', card.mediaData.caption || '', card.mediaData.imageUrl || '');
  }
  if (card.tableData) {
    parts.push(card.tableData.title || '');
    parts.push(...card.tableData.columns.map((c) => c.header));
    for (const row of card.tableData.rows) {
      parts.push(...Object.values(row.cells).map(String));
    }
  }
  if (card.columnData) {
    parts.push(card.columnData.title || '');
    for (const item of card.columnData.items) {
      parts.push(item.title || '', item.text || '', item.body || '', item.tag || '');
    }
  }
  if (card.boardData) {
    parts.push(card.boardData.title || '', card.boardData.description || '');
    if (card.boardData.tags) parts.push(...card.boardData.tags);
  }
  if (card.liveData) {
    parts.push(card.liveData.title || '', ...(card.liveData.actionLog || []));
  }
  return parts.join(' ').toLowerCase();
}

export function computeBoundingZone(
  cards: BoardCard[],
  padding: number = 48
): { x: number; y: number; width: number; height: number } {
  if (cards.length === 0) {
    return { x: 40, y: 40, width: 640, height: 420 };
  }
  const minX = Math.min(...cards.map((c) => c.x));
  const minY = Math.min(...cards.map((c) => c.y));
  const maxX = Math.max(...cards.map((c) => c.x + (c.width || 320)));
  const maxY = Math.max(...cards.map((c) => c.y + (c.height || 300)));

  return {
    x: Math.round(minX - padding),
    y: Math.round(minY - padding - 24), // extra top space for zone header
    width: Math.round(maxX - minX + padding * 2),
    height: Math.round(maxY - minY + padding * 2 + 24),
  };
}

export function computeBoardSummary(
  board: BoardData,
  workspace?: WorkspaceSummary,
  parentBoardId?: string
) {
  const cards = parentBoardId
    ? board.cards.filter((c) => (c.parentBoardId || 'root') === parentBoardId)
    : board.cards;
  const zones = parentBoardId
    ? board.zones.filter((z) => (z.parentBoardId || 'root') === parentBoardId)
    : board.zones;
  const connections = parentBoardId
    ? board.connections.filter((c) => (c.parentBoardId || 'root') === parentBoardId)
    : board.connections;

  const activeCards = cards.filter((c) => c.status !== 'archived');
  const archivedCards = cards.filter((c) => c.status === 'archived');

  const byType: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  let totalTasks = 0;
  let completedTasks = 0;
  const pendingTasks: Array<{ cardId: string; cardTitle: string; task: string }> = [];

  for (const c of activeCards) {
    byType[c.type] = (byType[c.type] || 0) + 1;
    const st = c.status || 'backlog';
    byStatus[st] = (byStatus[st] || 0) + 1;

    if (c.noteData?.checklist) {
      for (const item of c.noteData.checklist) {
        totalTasks++;
        if (item.completed) completedTasks++;
        else pendingTasks.push({ cardId: c.id, cardTitle: c.title, task: item.text });
      }
    }
    if (c.checklistData?.items) {
      for (const item of c.checklistData.items) {
        totalTasks++;
        if (item.completed) completedTasks++;
        else pendingTasks.push({ cardId: c.id, cardTitle: c.title, task: item.text });
      }
    }
    if (c.columnData?.items) {
      for (const item of c.columnData.items) {
        if (item.done !== undefined) {
          totalTasks++;
          if (item.done) completedTasks++;
          else
            pendingTasks.push({
              cardId: c.id,
              cardTitle: c.title,
              task: item.title || item.text || 'Item',
            });
        }
      }
    }
  }

  const subBoards = activeCards
    .filter((c) => c.type === 'board')
    .map((c) => ({
      id: c.id,
      title: c.boardData?.title || c.title,
      childCardCount: board.cards.filter((child) => child.parentBoardId === c.id).length,
    }));

  const completionPct =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : null;

  const lines: string[] = [
    `# ${workspace ? `${workspace.icon || '📋'} ${workspace.title}` : 'Pampo Board Summary'}`,
    workspace?.description ? `> ${workspace.description}` : '',
    '',
    `- **Sync Version:** ${board.version}`,
    `- **Active Cards:** ${activeCards.length} (${archivedCards.length} archived)`,
    `- **Zones:** ${zones.length}`,
    `- **Connections:** ${connections.length}`,
    `- **Sub-Boards:** ${subBoards.length}`,
    totalTasks > 0
      ? `- **Checklist Progress:** ${completedTasks}/${totalTasks} (${completionPct}%)`
      : `- **Checklist Progress:** No checklist items`,
    '',
    '## Cards by Type',
    ...Object.entries(byType).map(([k, v]) => `- \`${k}\`: ${v}`),
    '',
    '## Cards by Status',
    ...Object.entries(byStatus).map(([k, v]) => `- \`${k}\`: ${v}`),
  ];

  if (zones.length > 0) {
    lines.push('', '## Zones');
    for (const z of zones) {
      lines.push(`- **${z.title}** (\`${z.id}\`)${z.description ? ` — ${z.description}` : ''}`);
    }
  }

  if (pendingTasks.length > 0) {
    lines.push('', `## Pending Tasks (${pendingTasks.length})`);
    for (const t of pendingTasks.slice(0, 25)) {
      lines.push(`- [ ] ${t.task} *(in "${t.cardTitle}")*`);
    }
    if (pendingTasks.length > 25) {
      lines.push(`- ...and ${pendingTasks.length - 25} more`);
    }
  }

  return {
    stats: {
      version: board.version,
      activeCards: activeCards.length,
      archivedCards: archivedCards.length,
      zones: zones.length,
      connections: connections.length,
      subBoards,
      byType,
      byStatus,
      tasks: {
        total: totalTasks,
        completed: completedTasks,
        pending: totalTasks - completedTasks,
        completionPct,
      },
    },
    pendingTasks,
    markdown: lines.filter((l) => l !== undefined).join('\n'),
  };
}
