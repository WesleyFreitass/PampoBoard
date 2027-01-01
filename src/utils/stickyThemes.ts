export type StickyPresetColor =
  | 'yellow'
  | 'pink'
  | 'mint'
  | 'blue'
  | 'lavender'
  | 'peach'
  | 'coral'
  | 'lime'
  | 'aqua'
  | 'lilac'
  | 'gold'
  | 'tangerine'
  | 'rose'
  | 'indigo'
  | 'white'
  | 'charcoal';

export interface StickyTheme {
  label: string;
  hex: string;
  borderHex: string;
  isDark?: boolean;
}

export const STICKY_THEMES: Record<StickyPresetColor, StickyTheme> = {
  // Clássicos Pastéis
  yellow: { label: 'Amarelo', hex: '#fef08a', borderHex: '#fde047' },
  pink: { label: 'Rosa', hex: '#fbcfe8', borderHex: '#f9a8d4' },
  mint: { label: 'Menta', hex: '#bbf7d0', borderHex: '#86efac' },
  blue: { label: 'Azul Céu', hex: '#bae6fd', borderHex: '#7dd3fc' },
  lavender: { label: 'Lavanda', hex: '#e9d5ff', borderHex: '#d8b4fe' },
  peach: { label: 'Pêssego', hex: '#fed7aa', borderHex: '#fdba74' },
  coral: { label: 'Coral', hex: '#fecaca', borderHex: '#fca5a5' },
  lime: { label: 'Lima', hex: '#d9f99d', borderHex: '#bef264' },
  // Mais Cores
  aqua: { label: 'Ciano', hex: '#a5f3fc', borderHex: '#67e8f9' },
  lilac: { label: 'Fúcsia', hex: '#f5d0fe', borderHex: '#f0abfc' },
  gold: { label: 'Dourado', hex: '#fcd34d', borderHex: '#f59e0b' },
  tangerine: { label: 'Tangerina', hex: '#fdba74', borderHex: '#fb923c' },
  rose: { label: 'Rosé', hex: '#fda4af', borderHex: '#fb7185' },
  indigo: { label: 'Índigo', hex: '#c7d2fe', borderHex: '#a5b4fc' },
  white: { label: 'Branco', hex: '#f8fafc', borderHex: '#cbd5e1' },
  charcoal: { label: 'Grafite', hex: '#27272a', borderHex: '#52525b', isDark: true },
};

export const STICKY_COLOR_KEYS: StickyPresetColor[] = Object.keys(
  STICKY_THEMES
) as StickyPresetColor[];

export const QUICK_STICKY_COLORS: StickyPresetColor[] = [
  'yellow',
  'pink',
  'mint',
  'blue',
  'lavender',
  'peach',
];

/**
 * Determine whether a hex color is dark (for contrasting text color).
 */
export function isHexDark(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  // Relative luminance heuristic
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.52;
}

/**
 * Resolve any sticky color key (preset name or custom #hex) into visual styling tokens.
 */
export function resolveStickyTheme(color?: string): StickyTheme {
  if (color && color in STICKY_THEMES) {
    return STICKY_THEMES[color as StickyPresetColor];
  }
  if (color && /^#[0-9a-fA-F]{6}$/.test(color)) {
    const dark = isHexDark(color);
    return {
      label: color.toUpperCase(),
      hex: color,
      borderHex: dark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.16)',
      isDark: dark,
    };
  }
  return STICKY_THEMES.yellow;
}
