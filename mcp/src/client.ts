import fs from 'fs';
import path from 'path';
import type {
  AuthResponse,
  AuthUser,
  BoardData,
  DeltaSyncPayload,
  WorkspaceMember,
  WorkspaceSummary,
} from './types.js';

export interface PampoClientConfig {
  baseUrl: string;
  token?: string;
  email?: string;
  password?: string;
  githubUsername?: string;
}

function normalizeBaseUrl(raw: string): string {
  let url = raw.trim().replace(/\/+$/, '');
  if (url.endsWith('/api')) {
    url = url.slice(0, -4);
  }
  return url;
}

export class PampoBoardClient {
  private baseUrl: string;
  private token: string | null;
  private email?: string;
  private password?: string;
  private githubUsername?: string;
  private currentUser: AuthUser | null = null;

  constructor(config?: Partial<PampoClientConfig>) {
    this.baseUrl = normalizeBaseUrl(
      config?.baseUrl || process.env.PAMPO_API_URL || 'https://pampoboard.pampo.tech'
    );
    this.token = config?.token || process.env.PAMPO_TOKEN || null;
    this.email = config?.email || process.env.PAMPO_EMAIL;
    this.password = config?.password || process.env.PAMPO_PASSWORD;
    this.githubUsername = config?.githubUsername || process.env.PAMPO_GITHUB_USERNAME;
  }

  getStatus() {
    return {
      apiUrl: this.baseUrl,
      authenticated: Boolean(this.token),
      hasAutoLoginCredentials: Boolean(
        (this.email && this.password) || this.githubUsername
      ),
      currentUser: this.currentUser,
    };
  }

  setToken(token: string | null, user?: AuthUser | null) {
    this.token = token;
    if (user !== undefined) {
      this.currentUser = user;
    }
  }

  private async ensureAuth(): Promise<void> {
    if (this.token) return;

    if (this.email && this.password) {
      await this.login(this.email, this.password);
      return;
    }

    if (this.githubUsername) {
      await this.loginWithGithub(this.githubUsername);
      return;
    }

    throw new Error(
      'Not authenticated. Configure PAMPO_TOKEN or PAMPO_EMAIL + PAMPO_PASSWORD environment variables, or call the auth_login tool first.'
    );
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit & { requireAuth?: boolean; isRetry?: boolean } = {}
  ): Promise<T> {
    const { requireAuth = true, isRetry = false, ...fetchOptions } = options;

    if (requireAuth) {
      await this.ensureAuth();
    }

    const url = `${this.baseUrl}/api${endpoint}`;
    const headers: Record<string, string> = {
      ...(fetchOptions.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(requireAuth && this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      ...((fetchOptions.headers as Record<string, string>) || {}),
    };

    const response = await fetch(url, {
      ...fetchOptions,
      headers,
    });

    // Auto re-login once if token expired and credentials are available
    if (
      response.status === 401 &&
      requireAuth &&
      !isRetry &&
      ((this.email && this.password) || this.githubUsername)
    ) {
      this.token = null;
      await this.ensureAuth();
      return this.request<T>(endpoint, { ...options, isRetry: true });
    }

    const text = await response.text();
    let data: unknown = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { raw: text };
      }
    }

    if (!response.ok) {
      const errMsg =
        (data as { error?: string; message?: string })?.error ||
        (data as { message?: string })?.message ||
        `HTTP ${response.status} ${response.statusText}`;
      throw new Error(`Pampo Board API error (${response.status}): ${errMsg}`);
    }

    return data as T;
  }

  // ---- Health ----
  async health(): Promise<{
    status: string;
    service: string;
    database: string;
    timestamp: string;
  }> {
    return this.request('/health', { requireAuth: false });
  }

  // ---- Auth ----
  async login(email: string, password: string): Promise<AuthResponse> {
    const res = await this.request<AuthResponse>('/auth/login', {
      method: 'POST',
      requireAuth: false,
      body: JSON.stringify({ email, password }),
    });
    this.token = res.token;
    this.currentUser = res.user;
    return res;
  }

  async register(name: string, email: string, password: string): Promise<AuthResponse> {
    const res = await this.request<AuthResponse>('/auth/register', {
      method: 'POST',
      requireAuth: false,
      body: JSON.stringify({ name, email, password }),
    });
    this.token = res.token;
    this.currentUser = res.user;
    return res;
  }

  async loginWithGithub(githubUsername: string): Promise<AuthResponse> {
    const res = await this.request<AuthResponse>('/auth/github', {
      method: 'POST',
      requireAuth: false,
      body: JSON.stringify({ githubUsername }),
    });
    this.token = res.token;
    this.currentUser = res.user;
    return res;
  }

  async getMe(): Promise<{ user: AuthUser }> {
    const res = await this.request<{ user: AuthUser }>('/auth/me');
    this.currentUser = res.user;
    return res;
  }

  async updateProfile(data: { name?: string; avatar?: string }): Promise<{ user: AuthUser }> {
    const res = await this.request<{ user: AuthUser }>('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    this.currentUser = res.user;
    return res;
  }

  // ---- Workspaces ----
  async listWorkspaces(): Promise<WorkspaceSummary[]> {
    return this.request<WorkspaceSummary[]>('/workspaces');
  }

  async createWorkspace(data: {
    title: string;
    description?: string;
    color?: string;
    icon?: string;
  }): Promise<WorkspaceSummary> {
    return this.request<WorkspaceSummary>('/workspaces', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateWorkspace(
    id: string,
    updates: {
      title?: string;
      description?: string;
      color?: string;
      icon?: string;
      isPublic?: boolean;
    }
  ): Promise<WorkspaceSummary> {
    return this.request<WorkspaceSummary>(`/workspaces/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
  }

  async deleteWorkspace(id: string): Promise<{ message: string }> {
    return this.request<{ message: string }>(`/workspaces/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }

  async joinWorkspace(token: string): Promise<WorkspaceSummary> {
    return this.request<WorkspaceSummary>('/workspaces/join', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
  }

  async createInvite(workspaceId: string): Promise<{ inviteToken: string }> {
    return this.request<{ inviteToken: string }>(
      `/workspaces/${encodeURIComponent(workspaceId)}/invite`,
      { method: 'POST' }
    );
  }

  async revokeInvite(workspaceId: string): Promise<{ success: boolean }> {
    return this.request<{ success: boolean }>(
      `/workspaces/${encodeURIComponent(workspaceId)}/invite`,
      { method: 'DELETE' }
    );
  }

  async listMembers(workspaceId: string): Promise<{ members: WorkspaceMember[] }> {
    return this.request<{ members: WorkspaceMember[] }>(
      `/workspaces/${encodeURIComponent(workspaceId)}/members`
    );
  }

  async removeMember(workspaceId: string, userId: string): Promise<{ success: boolean }> {
    return this.request<{ success: boolean }>(
      `/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    );
  }

  // ---- Boards ----
  async getBoardVersion(workspaceId: string): Promise<{ version: number }> {
    return this.request<{ version: number }>(
      `/boards/${encodeURIComponent(workspaceId)}/version`
    );
  }

  async getBoard(workspaceId: string): Promise<BoardData> {
    return this.request<BoardData>(`/boards/${encodeURIComponent(workspaceId)}`);
  }

  async syncDelta(
    workspaceId: string,
    payload: DeltaSyncPayload
  ): Promise<{ success: boolean; version: number; timestamp: number }> {
    return this.request<{ success: boolean; version: number; timestamp: number }>(
      `/boards/${encodeURIComponent(workspaceId)}/sync`,
      {
        method: 'POST',
        body: JSON.stringify({
          cards: payload.cards || [],
          connections: payload.connections || [],
          zones: payload.zones || [],
          deleted: {
            cards: payload.deleted?.cards || [],
            connections: payload.deleted?.connections || [],
            zones: payload.deleted?.zones || [],
          },
        }),
      }
    );
  }

  // ---- Upload ----
  async uploadBase64(
    dataUrl: string,
    filename?: string
  ): Promise<{ url: string; filename: string; size: number }> {
    return this.request<{ url: string; filename: string; size: number }>('/upload/base64', {
      method: 'POST',
      body: JSON.stringify({ dataUrl, filename }),
    });
  }

  async uploadFile(
    filePath: string
  ): Promise<{ url: string; filename: string; size: number }> {
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`File not found: ${resolved}`);
    }
    const buffer = fs.readFileSync(resolved);
    const filename = path.basename(resolved);
    const ext = path.extname(filename).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.svg': 'image/svg+xml',
      '.mp3': 'audio/mpeg',
      '.wav': 'audio/wav',
      '.ogg': 'audio/ogg',
      '.pdf': 'application/pdf',
    };
    const mimeType = mimeMap[ext] || 'application/octet-stream';

    const formData = new FormData();
    const blob = new Blob([buffer], { type: mimeType });
    formData.append('image', blob, filename);

    return this.request<{ url: string; filename: string; size: number }>('/upload/file', {
      method: 'POST',
      body: formData,
    });
  }

  // ---- Public Share ----
  async getSharedBoard(shareId: string): Promise<{
    workspace: {
      id: string;
      title: string;
      description: string;
      color: string;
      icon: string;
      author: { name: string; avatar: string } | null;
    };
    cards: BoardData['cards'];
    connections: BoardData['connections'];
    zones: BoardData['zones'];
  }> {
    return this.request(`/share/${encodeURIComponent(shareId)}`, {
      requireAuth: false,
    });
  }
}
