import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { PampoBoardClient } from '../client.js';

function jsonResult(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  };
}

export function registerWorkspaceTools(server: McpServer, client: PampoBoardClient) {
  server.tool(
    'list_workspaces',
    'List all Pampo Board workspaces (projects) owned by or shared with the authenticated user.',
    {},
    async () => {
      const workspaces = await client.listWorkspaces();
      return jsonResult({ count: workspaces.length, workspaces });
    }
  );

  server.tool(
    'create_workspace',
    'Create a new Pampo Board workspace (project board).',
    {
      title: z.string().min(1).describe('Workspace title'),
      description: z.string().optional().describe('Short description'),
      color: z.string().optional().describe('Hex accent color (e.g. "#3b82f6")'),
      icon: z.string().optional().describe('Emoji icon (e.g. "🚀", "🎮", "📁")'),
    },
    async ({ title, description, color, icon }) => {
      const ws = await client.createWorkspace({ title, description, color, icon });
      return jsonResult(ws);
    }
  );

  server.tool(
    'update_workspace',
    'Update workspace metadata (title, description, color, icon) or enable/disable public read-only sharing (isPublic).',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      title: z.string().min(1).optional().describe('New title'),
      description: z.string().optional().describe('New description'),
      color: z.string().optional().describe('New hex accent color'),
      icon: z.string().optional().describe('New emoji icon'),
      isPublic: z
        .boolean()
        .optional()
        .describe('Enable or disable public read-only sharing (generates shareToken when true)'),
    },
    async ({ workspaceId, ...updates }) => {
      const ws = await client.updateWorkspace(workspaceId, updates);
      return jsonResult(ws);
    }
  );

  server.tool(
    'delete_workspace',
    'Permanently delete a workspace and cascade-delete all its cards, zones, and connections. Owner only.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID to delete'),
    },
    async ({ workspaceId }) => {
      const res = await client.deleteWorkspace(workspaceId);
      return jsonResult({ deleted: true, workspaceId, ...res });
    }
  );

  server.tool(
    'list_workspace_members',
    'List the owner and all collaborators (editors) of a workspace.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
    },
    async ({ workspaceId }) => {
      const res = await client.listMembers(workspaceId);
      return jsonResult(res);
    }
  );

  server.tool(
    'create_workspace_invite',
    'Enable or fetch the collaborative edit invite token for a workspace. Owner only.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
    },
    async ({ workspaceId }) => {
      const res = await client.createInvite(workspaceId);
      const apiUrl = client.getStatus().apiUrl;
      return jsonResult({
        ...res,
        inviteUrl: `${apiUrl}/?invite=${res.inviteToken}`,
      });
    }
  );

  server.tool(
    'revoke_workspace_invite',
    'Disable the invite link for a workspace (existing members keep access). Owner only.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
    },
    async ({ workspaceId }) => {
      const res = await client.revokeInvite(workspaceId);
      return jsonResult(res);
    }
  );

  server.tool(
    'join_workspace',
    'Join a collaborative workspace as an editor using an invite token.',
    {
      inviteToken: z.string().min(1).describe('The invite token from the workspace owner'),
    },
    async ({ inviteToken }) => {
      const ws = await client.joinWorkspace(inviteToken);
      return jsonResult(ws);
    }
  );

  server.tool(
    'remove_workspace_member',
    'Remove a collaborator from a workspace (owner only), or pass userId="me" to leave a shared workspace.',
    {
      workspaceId: z.string().min(1).describe('Workspace ID'),
      userId: z
        .string()
        .min(1)
        .describe('Collaborator user ID to remove, or "me" to leave the workspace'),
    },
    async ({ workspaceId, userId }) => {
      const res = await client.removeMember(workspaceId, userId);
      return jsonResult(res);
    }
  );
}
