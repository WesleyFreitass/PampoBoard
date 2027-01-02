#!/usr/bin/env node
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import { PampoBoardClient } from './client.js';
import { computeBoardSummary } from './helpers.js';
import { registerAuthTools } from './tools/auth.js';
import { registerWorkspaceTools } from './tools/workspaces.js';
import { registerBoardTools } from './tools/boards.js';
import { registerCardTools } from './tools/cards.js';
import { registerZoneTools } from './tools/zones.js';
import { registerConnectionTools } from './tools/connections.js';
import { registerUploadTools } from './tools/upload.js';

const client = new PampoBoardClient();

const server = new McpServer({
  name: 'pampoboard-mcp',
  version: '1.0.0',
});

// ---- Register all 40 MCP Tools ----
registerAuthTools(server, client);
registerWorkspaceTools(server, client);
registerBoardTools(server, client);
registerCardTools(server, client);
registerZoneTools(server, client);
registerConnectionTools(server, client);
registerUploadTools(server, client);

// ---- Register MCP Resources ----
server.resource(
  'workspaces',
  'pampoboard://workspaces',
  {
    description: 'List of all Pampo Board workspaces accessible to the authenticated user',
    mimeType: 'application/json',
  },
  async (uri) => {
    const workspaces = await client.listWorkspaces();
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(workspaces, null, 2),
        },
      ],
    };
  }
);

server.resource(
  'workspace-board',
  new ResourceTemplate('pampoboard://workspace/{workspaceId}', { list: undefined }),
  {
    description: 'Full JSON state (cards, zones, connections, version) of a Pampo Board workspace',
    mimeType: 'application/json',
  },
  async (uri, { workspaceId }) => {
    const id = String(workspaceId);
    const board = await client.getBoard(id);
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(board, null, 2),
        },
      ],
    };
  }
);

server.resource(
  'workspace-summary',
  new ResourceTemplate('pampoboard://workspace/{workspaceId}/summary', { list: undefined }),
  {
    description: 'Markdown executive summary of a Pampo Board workspace (metrics, zones, pending tasks)',
    mimeType: 'text/markdown',
  },
  async (uri, { workspaceId }) => {
    const id = String(workspaceId);
    const [board, workspaces] = await Promise.all([
      client.getBoard(id),
      client.listWorkspaces().catch(() => []),
    ]);
    const ws = workspaces.find((w) => w.id === id);
    const summary = computeBoardSummary(board, ws);
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/markdown',
          text: summary.markdown,
        },
      ],
    };
  }
);

// ---- Register MCP Prompts ----
server.prompt(
  'create-project-board',
  'Scaffold a structured Pampo Board workspace with zones, notes, checklists, tables, and logical connections.',
  {
    projectName: z.string().describe('Name of the project or topic'),
    goal: z.string().describe('Main objective or scope of the board'),
  },
  ({ projectName, goal }) => ({
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text: [
            `Create a complete, visually well-organized Pampo Board workspace for "${projectName}".`,
            `Goal: ${goal}`,
            '',
            'Steps:',
            '1. Call create_workspace with a fitting icon, color, and description.',
            '2. Call create_cards_batch to populate the board atomically with:',
            '   - 2 to 3 clearly titled Zones (e.g. "Overview & Goals", "Execution & Tasks", "Resources & Metrics").',
            '   - A header text card, note cards with body & tags, checklist cards with actionable tasks, a table card for tracking milestones/metrics, and link/sub-board cards where helpful.',
            '   - Clean non-overlapping coordinates grouped inside their respective zones.',
            '   - Meaningful Connections (with labels and pulse/solid styles) linking related cards.',
            '3. Return a summary of the created workspace and its structure.',
          ].join('\n'),
        },
      },
    ],
  })
);

server.prompt(
  'summarize-board',
  'Inspect a Pampo Board workspace and generate an executive status report with pending tasks and recommendations.',
  {
    workspaceId: z.string().describe('Target workspace ID'),
  },
  ({ workspaceId }) => ({
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text: [
            `Analyze Pampo Board workspace "${workspaceId}".`,
            '1. Call get_board_summary and get_board for this workspace.',
            '2. Produce a clear executive report covering: current progress, completed vs pending tasks, key notes/decisions, blockers, and suggested next steps.',
          ].join('\n'),
        },
      },
    ],
  })
);

server.prompt(
  'organize-board',
  'Inspect an existing Pampo Board workspace, organize scattered cards into logical zones, align layout, and add missing connections.',
  {
    workspaceId: z.string().describe('Target workspace ID'),
  },
  ({ workspaceId }) => ({
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text: [
            `Organize Pampo Board workspace "${workspaceId}".`,
            '1. Call get_board to inspect all active cards, zones, and connections.',
            '2. Group related cards logically, reposition them cleanly with move_cards or auto_layout_cards, and wrap groups with create_zone (using wrapCardIds).',
            '3. Add any clearly missing logical connections with create_connection.',
            '4. Summarize the improvements made.',
          ].join('\n'),
        },
      },
    ],
  })
);

// ---- Start Stdio Transport ----
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Pampo Board MCP server running on stdio');
}

main().catch((err) => {
  console.error('Fatal error in Pampo Board MCP server:', err);
  process.exit(1);
});
