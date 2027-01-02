import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { PampoBoardClient } from '../client.js';

function jsonResult(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  };
}

export function registerAuthTools(server: McpServer, client: PampoBoardClient) {
  server.tool(
    'health_check',
    'Check Pampo Board API and MongoDB database connectivity status.',
    {},
    async () => {
      const res = await client.health();
      return jsonResult(res);
    }
  );

  server.tool(
    'auth_status',
    'Check current MCP server configuration (API URL, authentication state, and cached user).',
    {},
    async () => {
      return jsonResult(client.getStatus());
    }
  );

  server.tool(
    'auth_login',
    'Authenticate with Pampo Board using email and password. Stores the JWT token for subsequent MCP tool calls.',
    {
      email: z.string().email().describe('User email address'),
      password: z.string().min(1).describe('User password'),
    },
    async ({ email, password }) => {
      const res = await client.login(email, password);
      return jsonResult({
        authenticated: true,
        user: res.user,
        defaultWorkspaceId: res.defaultWorkspaceId,
      });
    }
  );

  server.tool(
    'auth_register',
    'Register a new Pampo Board account (automatically creates a default workspace and logs in).',
    {
      name: z.string().min(1).describe('Display name'),
      email: z.string().email().describe('Email address'),
      password: z.string().min(6).describe('Password (min 6 characters)'),
    },
    async ({ name, email, password }) => {
      const res = await client.register(name, email, password);
      return jsonResult({
        registered: true,
        user: res.user,
        defaultWorkspaceId: res.defaultWorkspaceId,
      });
    }
  );

  server.tool(
    'auth_me',
    'Get the currently authenticated Pampo Board user profile.',
    {},
    async () => {
      const res = await client.getMe();
      return jsonResult(res);
    }
  );

  server.tool(
    'auth_update_profile',
    'Update the authenticated user display name and/or avatar URL.',
    {
      name: z.string().min(1).optional().describe('New display name'),
      avatar: z.string().url().optional().describe('New avatar image URL'),
    },
    async ({ name, avatar }) => {
      const res = await client.updateProfile({ name, avatar });
      return jsonResult(res);
    }
  );
}
