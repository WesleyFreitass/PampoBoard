import React, { useRef, useEffect } from 'react';
import { BoardCard, TextCardData } from '../../types/board';
import { GripVertical, Minus, Plus } from 'lucide-react';
import { sound } from '../../utils/sound';

interface TextCardProps {
  card: BoardCard;
  onUpdate: (updates: Partial<BoardCard>) => void;
  onDragStart?: (e: React.PointerEvent) => void;
  isSelected?: boolean;
}

const FONT_STYLES: Record<
  'h1' | 'h2' | 'h3' | 'body',
  { label: string; className: string; defaultPx: number }
> = {
  h1: { label: 'H1', className: 'text-3xl font-extrabold tracking-tight leading-tight', defaultPx: 30 },
  h2: { label: 'H2', className: 'text-xl font-bold tracking-tight leading-snug', defaultPx: 20 },
  h3: { label: 'H3', className: 'text-base font-semibold leading-normal', defaultPx: 16 },
  body: { label: 'P', className: 'text-sm font-normal leading-relaxed text-neutral-300', defaultPx: 14 },
};

const TEXT_COLORS = [
  { id: '#f8fafc', label: 'Branco', class: 'bg-white' },
  { id: '#38bdf8', label: 'Azul', class: 'bg-sky-400' },
  { id: '#34d399', label: 'Verde', class: 'bg-emerald-400' },
  { id: '#fbbf24', label: 'Amarelo', class: 'bg-amber-400' },
  { id: '#f43f5e', label: 'Rosa', class: 'bg-rose-500' },
  { id: '#c084fc', label: 'Roxo', class: 'bg-purple-400' },
  { id: '#94a3b8', label: 'Cinza', class: 'bg-slate-400' },
];

export const TextCard: React.FC<TextCardProps> = ({
  card,
  onUpdate,
  onDragStart,
  isSelected,
}) => {
  const textData: TextCardData = card.textData || {
    text: card.title || 'Título',
    fontSize: 'h1',
    color: '#f8fafc',
  };

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const currentStyle = FONT_STYLES[textData.fontSize] || FONT_STYLES.h1;
  const activePx = textData.customFontSize ?? currentStyle.defaultPx;

  // Auto-resize textarea height to fit content when text, size, or card width changes
  const adjustHeight = () => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      const scrollHeight = textareaRef.current.scrollHeight;
      textareaRef.current.style.height = `${Math.max(40, scrollHeight)}px`;
      if (scrollHeight + 16 > card.height) {
        onUpdate({ height: Math.max(48, scrollHeight + 16) });
      }
    }
  };

  useEffect(() => {
    adjustHeight();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textData.text, textData.fontSize, textData.customFontSize, card.width]);

  const handleStepFontSize = (delta: number) => {
    sound.playClick();
    const nextPx = Math.min(120, Math.max(12, activePx + delta));
    onUpdate({
      textData: { ...textData, customFontSize: nextPx },
    });
  };

  const handlePointerDownWrapper = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement;
    if (target.tagName !== 'TEXTAREA' && target.tagName !== 'BUTTON' && !target.closest('button')) {
      onDragStart?.(e);
    }
  };

  return (
    <div
      onPointerDown={handlePointerDownWrapper}
      className="relative group/text w-full h-full select-none cursor-grab active:cursor-grabbing p-1"
    >
      {/* Floating Font Size & Color Bar on Selection */}
      {isSelected && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute -top-11 left-0 z-40 flex items-center gap-1.5 px-2 py-1 rounded-xl bg-neutral-900/95 backdrop-blur-md border border-neutral-700/80 shadow-xl text-xs animate-in fade-in duration-100 whitespace-nowrap"
        >
          {/* Font Sizes: H1, H2, H3, P */}
          <div className="flex items-center gap-0.5 bg-black/40 p-0.5 rounded-lg border border-white/5">
            {(['h1', 'h2', 'h3', 'body'] as const).map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => {
                  sound.playClick();
                  onUpdate({
                    textData: { ...textData, fontSize: size, customFontSize: undefined },
                  });
                }}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition-all ${
                  textData.fontSize === size && !textData.customFontSize
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {FONT_STYLES[size].label}
              </button>
            ))}
          </div>

          {/* Fine-grained Font Size (- / px / +) */}
          <div className="flex items-center gap-0.5 bg-black/40 p-0.5 rounded-lg border border-white/5">
            <button
              type="button"
              title="Diminuir tamanho da fonte"
              onClick={() => handleStepFontSize(-4)}
              className="p-0.5 rounded text-neutral-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="px-1 text-[10px] font-mono text-neutral-200 min-w-[28px] text-center">
              {activePx}px
            </span>
            <button
              type="button"
              title="Aumentar tamanho da fonte"
              onClick={() => handleStepFontSize(4)}
              className="p-0.5 rounded text-neutral-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          <div className="w-px h-3 bg-neutral-700" />

          {/* Color Dots */}
          <div className="flex items-center gap-1">
            {TEXT_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                title={c.label}
                onClick={() =>
                  onUpdate({
                    textData: { ...textData, color: c.id },
                  })
                }
                className={`w-3.5 h-3.5 rounded-full transition-transform hover:scale-125 ${c.class} ${
                  textData.color === c.id ? 'ring-2 ring-white scale-110' : 'opacity-80 hover:opacity-100'
                }`}
              />
            ))}
          </div>
        </div>
      )}

      {/* Main Text Content Area with subtle side drag handle */}
      <div className="flex items-start gap-1 w-full">
        <div
          onPointerDown={onDragStart}
          title="Arraste para mover o texto"
          className="pt-1.5 px-0.5 shrink-0 cursor-grab active:cursor-grabbing text-neutral-400 hover:text-white transition-opacity opacity-40 group-hover/text:opacity-90"
        >
          <GripVertical className="w-3.5 h-3.5" />
        </div>

        {/* Editable Free Text Area */}
        <textarea
          ref={textareaRef}
          value={textData.text}
          onChange={(e) => {
            onUpdate({
              textData: { ...textData, text: e.target.value },
              title: e.target.value.substring(0, 40) || 'Texto',
            });
            adjustHeight();
          }}
          onPointerDown={(e) => e.stopPropagation()}
          placeholder="Digite seu título ou texto..."
          style={{
            color: textData.color || '#f8fafc',
            ...(textData.customFontSize
              ? { fontSize: `${textData.customFontSize}px`, lineHeight: 1.2 }
              : {}),
          }}
          rows={1}
          className={`flex-1 w-full bg-transparent border-none focus:outline-none resize-none p-0.5 rounded hover:bg-white/[0.04] focus:bg-white/[0.06] transition-colors placeholder:text-neutral-600 cursor-text select-text ${currentStyle.className}`}
        />
      </div>
    </div>
  );
};
