import React, { useRef, useState } from 'react';
import { BoardCard, StickyCardData } from '../../types/board';
import { Palette, Trash2, Copy, GripVertical, Pipette, Type } from 'lucide-react';
import { sound } from '../../utils/sound';
import {
  STICKY_THEMES,
  STICKY_COLOR_KEYS,
  QUICK_STICKY_COLORS,
  resolveStickyTheme,
} from '../../utils/stickyThemes';

export { STICKY_THEMES };

interface StickyCardProps {
  card: BoardCard;
  onUpdate: (updates: Partial<BoardCard>) => void;
  onDelete?: () => void;
  onDuplicate?: () => void;
  onDragStart?: (e: React.PointerEvent) => void;
  isSelected?: boolean;
}

const STICKY_FONT_SIZES: Record<
  NonNullable<StickyCardData['fontSize']>,
  { label: string; className: string }
> = {
  small: { label: 'P', className: 'text-xs leading-relaxed' },
  normal: { label: 'M', className: 'text-sm leading-relaxed' },
  large: { label: 'G', className: 'text-lg leading-snug' },
  xlarge: { label: 'XG', className: 'text-2xl leading-snug font-semibold' },
};

const FONT_SIZE_ORDER: NonNullable<StickyCardData['fontSize']>[] = [
  'small',
  'normal',
  'large',
  'xlarge',
];

export const StickyCard: React.FC<StickyCardProps> = ({
  card,
  onUpdate,
  onDelete,
  onDuplicate,
  onDragStart,
  isSelected,
}) => {
  const stickyData: StickyCardData = card.stickyData || {
    text: card.title || '',
    color: 'yellow',
    fontSize: 'normal',
  };

  const [showColorMenu, setShowColorMenu] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const theme = resolveStickyTheme(stickyData.color);
  const fontSizeKey = stickyData.fontSize || 'normal';
  const fontStyle = STICKY_FONT_SIZES[fontSizeKey] || STICKY_FONT_SIZES.normal;

  const isDark = !!theme.isDark;
  const textColorClass = isDark ? 'text-neutral-100' : 'text-neutral-900';
  const placeholderClass = isDark
    ? 'placeholder:text-neutral-400/70'
    : 'placeholder:text-neutral-600/70';
  const actionBtnClass = isDark
    ? 'text-neutral-300 hover:text-white hover:bg-white/15'
    : 'text-neutral-700 hover:text-black hover:bg-black/10';

  const handlePointerDownWrapper = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement;
    if (
      target.tagName !== 'TEXTAREA' &&
      target.tagName !== 'BUTTON' &&
      target.tagName !== 'INPUT' &&
      !target.closest('button') &&
      !target.closest('textarea') &&
      !target.closest('input') &&
      !target.closest('[data-color-popover]')
    ) {
      onDragStart?.(e);
    }
  };

  const cycleFontSize = () => {
    sound.playClick();
    const idx = FONT_SIZE_ORDER.indexOf(fontSizeKey);
    const nextSize = FONT_SIZE_ORDER[(idx + 1) % FONT_SIZE_ORDER.length];
    onUpdate({
      stickyData: { ...stickyData, fontSize: nextSize },
    });
  };

  const selectColor = (colorValue: string) => {
    sound.playClick();
    onUpdate({
      stickyData: { ...stickyData, color: colorValue },
    });
  };

  return (
    <div
      onPointerDown={handlePointerDownWrapper}
      onMouseLeave={() => setShowColorMenu(false)}
      style={{
        backgroundColor: theme.hex,
        borderColor: theme.borderHex,
      }}
      className={`relative w-full h-full min-h-[140px] p-4 rounded-xl shadow-xl shadow-black/25 flex flex-col justify-between select-none transition-colors duration-150 cursor-grab active:cursor-grabbing border group/sticky ${textColorClass}`}
    >
      {/* Top Paper Pin & Drag Strip */}
      <div
        onPointerDown={onDragStart}
        title="Arraste para mover o post-it"
        className="flex items-center justify-between pb-2 cursor-grab active:cursor-grabbing select-none -mt-1 pt-0.5 shrink-0"
      >
        <div className="flex items-center gap-1.5 opacity-45 group-hover/sticky:opacity-85 transition-opacity">
          <GripVertical className="w-3.5 h-3.5" />
          <span className="text-[10px] font-bold uppercase tracking-wider">Post-it</span>
        </div>
        <div
          className={`w-8 h-2 rounded-full transition-colors ${
            isDark
              ? 'bg-white/20 group-hover/sticky:bg-white/35'
              : 'bg-black/15 group-hover/sticky:bg-black/25'
          }`}
        />
      </div>

      {/* Main Text Content */}
      <textarea
        ref={textareaRef}
        value={stickyData.text}
        onChange={(e) => {
          onUpdate({
            stickyData: { ...stickyData, text: e.target.value },
            title: e.target.value.substring(0, 30) || 'Post-it',
          });
        }}
        onPointerDown={(e) => e.stopPropagation()}
        placeholder="Escreva seu lembrete ou ideia..."
        className={`w-full flex-1 min-h-0 bg-transparent border-none focus:outline-none resize-none font-medium p-0 cursor-text select-text overflow-y-auto ${fontStyle.className} ${textColorClass} ${placeholderClass}`}
      />

      {/* Footer Controls on Hover or Selection */}
      <div
        className={`pt-2 flex items-center justify-between gap-1 shrink-0 transition-opacity ${
          isSelected || showColorMenu
            ? 'opacity-100'
            : 'opacity-0 group-hover/sticky:opacity-100'
        }`}
      >
        {/* Quick Color Swatches + More Colors Trigger */}
        <div
          className="flex items-center gap-1 flex-wrap"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {QUICK_STICKY_COLORS.map((colorKey) => (
            <button
              key={colorKey}
              type="button"
              title={STICKY_THEMES[colorKey].label}
              onClick={() => selectColor(colorKey)}
              style={{ backgroundColor: STICKY_THEMES[colorKey].hex }}
              className={`w-3.5 h-3.5 rounded-full border border-black/25 transition-transform hover:scale-125 ${
                stickyData.color === colorKey
                  ? isDark
                    ? 'ring-2 ring-white scale-110'
                    : 'ring-2 ring-black scale-110'
                  : ''
              }`}
            />
          ))}

          {/* Expanded Color Palette Button */}
          <button
            type="button"
            title="Mais cores (16 cores + cor personalizada)"
            onClick={(e) => {
              e.stopPropagation();
              setShowColorMenu(!showColorMenu);
            }}
            className={`p-1 rounded-full transition-colors ${actionBtnClass} ${
              showColorMenu ? (isDark ? 'bg-white/20' : 'bg-black/15') : ''
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Font Size + Duplicate + Delete */}
        <div
          className="flex items-center gap-0.5 shrink-0"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            title={`Tamanho do texto: ${fontStyle.label} (clique para alternar)`}
            onClick={cycleFontSize}
            className={`px-1.5 py-0.5 rounded text-[10px] font-bold flex items-center gap-0.5 transition-colors ${actionBtnClass}`}
          >
            <Type className="w-3 h-3" />
            <span>{fontStyle.label}</span>
          </button>

          {onDuplicate && (
            <button
              type="button"
              title="Duplicar post-it"
              onClick={onDuplicate}
              className={`p-1 rounded transition-colors ${actionBtnClass}`}
            >
              <Copy className="w-3 h-3" />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              title="Excluir post-it"
              onClick={onDelete}
              className={`p-1 rounded transition-colors ${
                isDark
                  ? 'text-neutral-300 hover:text-rose-400 hover:bg-rose-500/20'
                  : 'text-neutral-700 hover:text-rose-600 hover:bg-rose-500/20'
              }`}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Expanded 16-Color + Custom Color Popover */}
      {showColorMenu && (
        <div
          data-color-popover
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-11 left-2 z-50 w-52 p-2.5 rounded-xl bg-neutral-900/95 backdrop-blur-xl border border-neutral-700 shadow-2xl text-neutral-200 space-y-2 animate-in fade-in zoom-in-95 duration-100"
        >
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
            <span>Cores do Post-it</span>
            <span className="font-mono text-neutral-500">{theme.label}</span>
          </div>

          <div className="grid grid-cols-8 gap-1.5">
            {STICKY_COLOR_KEYS.map((colorKey) => {
              const t = STICKY_THEMES[colorKey];
              const active = stickyData.color === colorKey;
              return (
                <button
                  key={colorKey}
                  type="button"
                  title={t.label}
                  onClick={() => {
                    selectColor(colorKey);
                    setShowColorMenu(false);
                  }}
                  style={{ backgroundColor: t.hex }}
                  className={`w-5 h-5 rounded-full border transition-transform hover:scale-120 ${
                    active
                      ? 'ring-2 ring-white border-white scale-110'
                      : 'border-white/25'
                  }`}
                />
              );
            })}
          </div>

          {/* Custom Hex Color Picker */}
          <label className="flex items-center justify-between gap-2 pt-1.5 border-t border-neutral-800 cursor-pointer group/custom">
            <span className="flex items-center gap-1.5 text-[11px] text-neutral-300 group-hover/custom:text-white transition-colors">
              <Pipette className="w-3.5 h-3.5 text-indigo-400" />
              <span>Cor personalizada</span>
            </span>
            <input
              type="color"
              value={theme.hex}
              onChange={(e) => selectColor(e.target.value)}
              className="w-6 h-5 rounded border border-neutral-600 bg-transparent cursor-pointer p-0"
            />
          </label>
        </div>
      )}
    </div>
  );
};
