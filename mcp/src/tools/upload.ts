import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { PampoBoardClient } from '../client.js';
import { buildCard } from '../helpers.js';

function jsonResult(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  };
}

export function registerUploadTools(server: McpServer, client: PampoBoardClient) {
  server.tool(
    'upload_image_base64',
    'Upload a base64 dataUrl image to Pampo Board storage, and optionally create a media card with it directly on a workspace.',
    {
      dataUrl: z
        .string()
        .min(1)
        .describe('Base64 data URL (e.g. "data:image/png;base64,...")'),
      filename: z.string().optional().describe('Optional filename hint'),
      createCardInWorkspaceId: z
        .string()
        .optional()
        .describe('If provided, automatically creates a media card on this workspace'),
      cardTitle: z.string().optional().describe('Title for the created media card'),
      caption: z.string().optional().describe('Caption for the created media card'),
      x: z.number().optional(),
      y: z.number().optional(),
      parentBoardId: z.string().optional().default('root'),
    },
    async ({
      dataUrl,
      filename,
      createCardInWorkspaceId,
      cardTitle,
      caption,
      x,
      y,
      parentBoardId,
    }) => {
      const uploaded = await client.uploadBase64(dataUrl, filename);
      if (!createCardInWorkspaceId) {
        return jsonResult(uploaded);
      }

      const board = await client.getBoard(createCardInWorkspaceId);
      const card = buildCard(
        {
          type: 'media',
          title: cardTitle || filename || 'Imagem',
          x,
          y,
          parentBoardId,
          mediaData: {
            title: cardTitle || filename || 'Imagem',
            mediaType: 'image',
            imageUrl: uploaded.url,
            caption: caption || '',
            fileSize: `${Math.round(uploaded.size / 1024)} KB`,
          },
        },
        createCardInWorkspaceId,
        board.cards
      );

      const sync = await client.syncDelta(createCardInWorkspaceId, {
        cards: [card],
        deleted: { cards: [], connections: [], zones: [] },
      });

      return jsonResult({ uploaded, card, version: sync.version });
    }
  );

  server.tool(
    'upload_image_file',
    'Upload a local image/media file from disk to Pampo Board storage, and optionally create a media card with it directly on a workspace.',
    {
      filePath: z.string().min(1).describe('Absolute or relative path to the local file'),
      createCardInWorkspaceId: z
        .string()
        .optional()
        .describe('If provided, automatically creates a media card on this workspace'),
      cardTitle: z.string().optional().describe('Title for the created media card'),
      caption: z.string().optional().describe('Caption for the created media card'),
      x: z.number().optional(),
      y: z.number().optional(),
      parentBoardId: z.string().optional().default('root'),
    },
    async ({
      filePath,
      createCardInWorkspaceId,
      cardTitle,
      caption,
      x,
      y,
      parentBoardId,
    }) => {
      const uploaded = await client.uploadFile(filePath);
      if (!createCardInWorkspaceId) {
        return jsonResult(uploaded);
      }

      const board = await client.getBoard(createCardInWorkspaceId);
      const card = buildCard(
        {
          type: 'media',
          title: cardTitle || uploaded.filename,
          x,
          y,
          parentBoardId,
          mediaData: {
            title: cardTitle || uploaded.filename,
            mediaType: 'image',
            imageUrl: uploaded.url,
            caption: caption || '',
            fileSize: `${Math.round(uploaded.size / 1024)} KB`,
          },
        },
        createCardInWorkspaceId,
        board.cards
      );

      const sync = await client.syncDelta(createCardInWorkspaceId, {
        cards: [card],
        deleted: { cards: [], connections: [], zones: [] },
      });

      return jsonResult({ uploaded, card, version: sync.version });
    }
  );
}
