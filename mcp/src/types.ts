export type CardType =
  | 'note'
  | 'sticky'
  | 'text'
  | 'checklist'
  | 'live'
  | 'media'
  | 'link'
  | 'table'
  | 'column'
  | 'board';

export type CardColor =
  | 'default'
  | 'slate'
  | 'lavender'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'cyan';

export type CardStatus = 'backlog' | 'in_progress' | 'done' | 'archived';

export type PortPosition = 'top' | 'right' | 'bottom' | 'left';

export type ConnectionStyle = 'solid' | 'dashed' | 'pulse';

export interface ChecklistItem {
  id: string;
  text: string;
  completed: boolean;
}

export interface NoteCardData {
  title: string;
  body: string;
  isCode?: boolean;
  language?: string;
  checklist?: ChecklistItem[];
  codeSnippet?: {
    code: string;
    language: string;
  };
  tags?: string[];
}

export interface ChecklistCardData {
  title: string;
  items: ChecklistItem[];
}

export interface StickyCardData {
  text: string;
  color: string;
  fontSize?: 'small' | 'normal' | 'large' | 'xlarge';
}

export interface TextCardData {
  text: string;
  fontSize: 'h1' | 'h2' | 'h3' | 'body';
  customFontSize?: number;
  color?: string;
}

export interface LiveCardData {
  title: string;
  mode: 'counter' | 'toggle' | 'trigger' | 'slider';
  value: number;
  isActive: boolean;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  status: 'idle' | 'pulsing' | 'active' | 'success';
  lastFiredAt?: number;
  actionLog?: string[];
}

export interface MediaCardData {
  title: string;
  mediaType: '3d' | 'audio' | 'image';
  modelGeometry?: 'torus' | 'dodecahedron' | 'cube' | 'knot' | 'cylinder';
  wireframe?: boolean;
  modelColor?: string;
  autoRotate?: boolean;
  audioPlaying?: boolean;
  audioDuration?: number;
  audioProgress?: number;
  waveformData?: number[];
  imageUrl?: string;
  caption?: string;
  fileSize?: string;
}

export interface SmartLinkData {
  url: string;
  title: string;
  description: string;
  favicon?: string;
  coverImage?: string;
  status: 'online' | 'degraded' | 'offline' | 'checking';
  latencyMs: number;
  lastChecked: string;
  sslSecure: boolean;
}

export interface TableColumn {
  id: string;
  header: string;
  type: 'text' | 'number' | 'status' | 'checkbox';
  width?: number;
}

export interface TableRow {
  id: string;
  cells: Record<string, string | number | boolean>;
}

export interface TableCardData {
  title: string;
  columns: TableColumn[];
  rows: TableRow[];
}

export type ColumnItemType = 'note' | 'checklist' | 'table' | 'link' | 'task' | 'media';

export interface ColumnItem {
  id: string;
  type?: ColumnItemType;
  title?: string;
  text?: string;
  done?: boolean;
  body?: string;
  checklist?: ChecklistItem[];
  tableData?: TableCardData;
  linkData?: SmartLinkData;
  mediaData?: MediaCardData;
  tag?: string;
}

export interface ColumnCardData {
  title: string;
  items: ColumnItem[];
}

export interface SubBoardCardData {
  title: string;
  description: string;
  itemCount: number;
  coverColor: string;
  icon?: string;
  tags?: string[];
}

export interface BoardCard {
  id: string;
  type: CardType;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: CardColor;
  zIndex: number;
  status?: CardStatus;
  zoneId?: string | null;
  rootBoardId?: string;
  parentBoardId?: string;
  noteData?: NoteCardData | null;
  checklistData?: ChecklistCardData | null;
  liveData?: LiveCardData | null;
  mediaData?: MediaCardData | null;
  linkData?: SmartLinkData | null;
  tableData?: TableCardData | null;
  columnData?: ColumnCardData | null;
  boardData?: SubBoardCardData | null;
  textData?: TextCardData | null;
  stickyData?: StickyCardData | null;
}

export interface Connection {
  id: string;
  fromCardId: string;
  fromPort: PortPosition;
  fromItemId?: string;
  toCardId: string;
  toPort: PortPosition;
  toItemId?: string;
  rootBoardId?: string;
  parentBoardId?: string;
  label?: string;
  style?: ConnectionStyle;
  color?: string;
}

export interface Zone {
  id: string;
  title: string;
  description?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  rootBoardId?: string;
  parentBoardId?: string;
}

export interface BoardData {
  version: number;
  cards: BoardCard[];
  connections: Connection[];
  zones: Zone[];
}

export interface DeltaSyncPayload {
  cards?: BoardCard[];
  connections?: Connection[];
  zones?: Zone[];
  deleted: {
    cards: string[];
    connections: string[];
    zones: string[];
  };
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatar: string;
  role: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
  defaultWorkspaceId?: string | null;
}

export interface WorkspaceSummary {
  id: string;
  title: string;
  description?: string;
  color?: string;
  icon?: string;
  isDefault?: boolean;
  isPublic?: boolean;
  shareToken?: string;
  isOwner?: boolean;
  isShared?: boolean;
  inviteToken?: string;
  memberCount?: number;
  updatedAt: number;
}

export interface WorkspaceMember {
  id: string;
  name: string;
  avatar: string;
  email: string;
  role: 'owner' | 'editor';
}
