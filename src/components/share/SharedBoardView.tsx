import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Eye, Lock, Minus, Plus, Maximize2, ChevronRight } from 'lucide-react';
import { api } from '../../services/api';
import { BoardCard, Connection, Zone } from '../../types/board';
import { computeBezierPath, getPortCoordinates } from '../../utils/bezier';
import { resolveStickyTheme } from '../../utils/stickyThemes';
import { PampoLogo } from '../common/PampoLogo';

interface SharedData {
  workspace: { id: string; title: string; description?: string; author?: { name: string; avatar?: string } | null };
  cards: BoardCard[];
  connections: Connection[];
  zones: Zone[];
}

const STICKY_FONT_CLASSES: Record<string, string> = {
  small: 'text-xs',
  normal: 'text-sm',
  large: 'text-lg',
  xlarge: 'text-2xl',
};

const CARD_BORDER: Record<string, string> = {
  default: '#2e3140',
  slate: '#333748',
  lavender: 'rgba(107,33,168,0.5)',
  emerald: 'rgba(6,95,70,0.6)',
  amber: 'rgba(146,64,14,0.6)',
  rose: 'rgba(159,18,57,0.6)',
  cyan: 'rgba(14,116,144,0.6)',
};

const CardBody: React.FC<{ card: BoardCard; onOpenBoard: (c: BoardCard) => void }> = ({ card, onOpenBoard }) => {
  if (card.type === 'sticky') {
    const theme = resolveStickyTheme(card.stickyData?.color);
    const fontClass = STICKY_FONT_CLASSES[card.stickyData?.fontSize || 'normal'] || 'text-sm';
    return (
      <div
        className={`w-full h-full p-3 font-semibold whitespace-pre-wrap overflow-hidden ${fontClass} ${
          theme.isDark ? 'text-neutral-100' : 'text-neutral-900'
        }`}
        style={{ background: theme.hex }}
      >
        {card.stickyData?.text ?? card.title}
      </div>
    );
  }

  if (card.type === 'text') {
    const size = { h1: 'text-4xl', h2: 'text-2xl', h3: 'text-xl', body: 'text-base' }[card.textData?.fontSize || 'body'];
    return (
      <div
        className={`w-full h-full ${size} font-bold text-neutral-100 whitespace-pre-wrap overflow-hidden`}
        style={{
          color: card.textData?.color,
          ...(card.textData?.customFontSize ? { fontSize: `${card.textData.customFontSize}px`, lineHeight: 1.2 } : {}),
        }}
      >
        {card.textData?.text ?? card.title}
      </div>
    );
  }

  const header = (
    <div className="px-3 py-2 border-b border-white/5 text-xs font-bold text-neutral-100 truncate">{card.title}</div>
  );

  if (card.type === 'media' && card.mediaData) {
    return (
      <div className="w-full h-full flex flex-col">
        {header}
        {card.mediaData.imageUrl ? (
          <img src={card.mediaData.imageUrl} alt={card.mediaData.caption || card.title} className="flex-1 min-h-0 w-full object-contain bg-black/30" draggable={false} />
        ) : (
          <div className="flex-1 flex items-center justify-center text-[11px] text-neutral-500">
            Mídia {card.mediaData.mediaType === '3d' ? '3D' : 'de áudio'}
          </div>
        )}
        {card.mediaData.caption && <div className="px-3 py-1.5 text-[11px] text-neutral-400 truncate">{card.mediaData.caption}</div>}
      </div>
    );
  }

  if (card.type === 'column' && card.columnData) {
    return (
      <div className="w-full h-full flex flex-col">
        <div className="px-3 py-2 border-b border-white/5 text-xs font-bold text-purple-300 flex justify-between">
          <span className="truncate">{card.columnData.title || card.title}</span>
          <span className="font-mono text-[10px] text-purple-400">{card.columnData.items?.length ?? 0}</span>
        </div>
        <div className="flex-1 overflow-hidden p-2 space-y-2">
          {(card.columnData.items || []).map((item) => (
            <div key={item.id} className="p-2 rounded-lg bg-black/40 border border-white/5 text-[11px] text-neutral-200">
              <div className="font-semibold truncate">{item.title || item.text || 'Item'}</div>
              {item.body && <div className="text-neutral-400 line-clamp-2">{item.body}</div>}
              {item.mediaData?.imageUrl && (
                <img src={item.mediaData.imageUrl} alt="" className="mt-1 w-full max-h-28 object-cover rounded" draggable={false} />
              )}
              {item.checklist?.map((c) => (
                <div key={c.id} className={c.completed ? 'text-emerald-400 line-through' : 'text-neutral-300'}>
                  {c.completed ? '☑' : '☐'} {c.text}
                </div>
              ))}
              {item.type === 'task' && <div className={item.done ? 'text-emerald-400' : 'text-neutral-400'}>{item.done ? '☑ Concluída' : '☐ Pendente'}</div>}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (card.type === 'table' && card.tableData) {
    const { columns = [], rows = [] } = card.tableData;
    return (
      <div className="w-full h-full flex flex-col">
        {header}
        <div className="flex-1 overflow-hidden text-[10px]">
          <table className="w-full text-left">
            <thead>
              <tr className="text-neutral-400 border-b border-white/5">
                {columns.map((c) => (
                  <th key={c.id} className="px-2 py-1 font-semibold">{c.header}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-white/5 text-neutral-200">
                  {columns.map((c) => (
                    <td key={c.id} className="px-2 py-1 truncate">{String(r.cells?.[c.id] ?? '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (card.type === 'link' && card.linkData) {
    return (
      <div className="w-full h-full flex flex-col">
        {header}
        <div className="p-3 text-[11px] space-y-1">
          <div className="text-neutral-200 font-semibold truncate">{card.linkData.title}</div>
          <div className="text-neutral-400 line-clamp-2">{card.linkData.description}</div>
          <a href={card.linkData.url} target="_blank" rel="noreferrer" className="text-cyan-400 hover:underline truncate block" onPointerDown={(e) => e.stopPropagation()}>
            {card.linkData.url}
          </a>
        </div>
      </div>
    );
  }

  if (card.type === 'board') {
    return (
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => onOpenBoard(card)}
        className="w-full h-full text-left flex flex-col hover:bg-white/5 transition-colors"
      >
        {header}
        <div className="p-3 text-[11px] text-neutral-400 flex-1">{card.boardData?.description || 'Sub-quadro'}</div>
        <div className="px-3 pb-2 text-[11px] text-cyan-400 flex items-center gap-1">
          Abrir sub-quadro <ChevronRight className="w-3 h-3" />
        </div>
      </button>
    );
  }

  if (card.type === 'live' && card.liveData) {
    return (
      <div className="w-full h-full flex flex-col">
        {header}
        <div className="flex-1 flex items-center justify-center text-2xl font-black text-cyan-300">
          {card.liveData.value}
          {card.liveData.unit ? <span className="text-xs ml-1 text-neutral-400">{card.liveData.unit}</span> : null}
        </div>
      </div>
    );
  }

  // note (default)
  return (
    <div className="w-full h-full flex flex-col">
      {header}
      <div className="flex-1 overflow-hidden p-3 text-[11px] text-neutral-300 whitespace-pre-wrap">
        {card.noteData?.body}
        {card.noteData?.checklist?.map((c) => (
          <div key={c.id} className={c.completed ? 'text-emerald-400 line-through' : ''}>
            {c.completed ? '☑' : '☐'} {c.text}
          </div>
        ))}
      </div>
    </div>
  );
};

export const SharedBoardView: React.FC<{ shareId: string }> = ({ shareId }) => {
  const [data, setData] = useState<SharedData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [crumbs, setCrumbs] = useState<{ id: string; title: string }[]>([{ id: 'root', title: 'Quadro' }]);
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const containerRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  const activeBoardId = crumbs[crumbs.length - 1].id;

  useEffect(() => {
    document.title = 'Quadro compartilhado — Pampo Board';
    api.share
      .get(shareId)
      .then((d) => setData(d as SharedData))
      .catch((e) => setError(e?.message || 'Não foi possível carregar o quadro'));
  }, [shareId]);

  const inBoard = (parent?: string) => (parent || 'root') === activeBoardId;
  const cards = useMemo(() => (data?.cards || []).filter((c) => inBoard(c.parentBoardId)), [data, activeBoardId]);
  const zones = useMemo(() => (data?.zones || []).filter((z) => inBoard(z.parentBoardId)), [data, activeBoardId]);
  const connections = useMemo(() => (data?.connections || []).filter((c) => inBoard(c.parentBoardId)), [data, activeBoardId]);

  const fit = () => {
    const el = containerRef.current;
    if (!el || cards.length === 0) {
      setView({ x: 0, y: 0, zoom: 1 });
      return;
    }
    const minX = Math.min(...cards.map((c) => c.x));
    const minY = Math.min(...cards.map((c) => c.y));
    const maxX = Math.max(...cards.map((c) => c.x + c.width));
    const maxY = Math.max(...cards.map((c) => c.y + c.height));
    const pad = 60;
    const zoom = Math.min(1, (el.clientWidth - pad * 2) / (maxX - minX || 1), (el.clientHeight - pad * 2) / (maxY - minY || 1));
    setView({
      zoom,
      x: (el.clientWidth - (maxX - minX) * zoom) / 2 - minX * zoom,
      y: (el.clientHeight - (maxY - minY) * zoom) / 2 - minY * zoom,
    });
  };

  useEffect(() => {
    if (data) fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, activeBoardId]);

  const zoomBy = (factor: number, cx?: number, cy?: number) => {
    const el = containerRef.current;
    const px = cx ?? (el ? el.clientWidth / 2 : 0);
    const py = cy ?? (el ? el.clientHeight / 2 : 0);
    setView((v) => {
      const zoom = Math.min(3, Math.max(0.1, v.zoom * factor));
      const k = zoom / v.zoom;
      return { zoom, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
    });
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomBy(e.deltaY < 0 ? 1.1 : 0.9, e.clientX - rect.left, e.clientY - rect.top);
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  if (error) {
    return (
      <div className="min-h-screen bg-[#0c0d12] text-neutral-100 flex flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center">
          <Lock className="w-6 h-6 text-amber-400" />
        </div>
        <h1 className="text-xl font-bold">Quadro indisponível</h1>
        <p className="text-sm text-neutral-400 max-w-sm">{error}</p>
        <a href="/" className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-semibold">
          Ir para o Pampo Board
        </a>
      </div>
    );
  }

  if (!data) {
    return <div className="min-h-screen bg-[#0c0d12] flex items-center justify-center text-sm text-neutral-400">Carregando quadro…</div>;
  }

  return (
    <div className="fixed inset-0 bg-[#111216] text-neutral-100 flex flex-col select-none">
      <header className="h-14 flex-shrink-0 px-4 flex items-center justify-between border-b border-white/5 bg-[#15161b]">
        <div className="flex items-center gap-3 min-w-0">
          <a href="/" title="Pampo Board">
            <PampoLogo size="sm" />
          </a>
          <div className="min-w-0">
            <div className="text-sm font-bold truncate">{data.workspace.title}</div>
            {data.workspace.author?.name && <div className="text-[11px] text-neutral-400 truncate">por {data.workspace.author.name}</div>}
          </div>
          {crumbs.length > 1 && (
            <button
              type="button"
              onClick={() => setCrumbs((c) => c.slice(0, -1))}
              className="ml-2 flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> {crumbs[crumbs.length - 2].title}
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-neutral-300 px-2.5 py-1 rounded-full border border-white/10 bg-white/5">
          <Eye className="w-3.5 h-3.5 text-emerald-400" /> Somente leitura
        </div>
      </header>

      <div
        ref={containerRef}
        className="relative flex-1 overflow-hidden cursor-grab active:cursor-grabbing touch-none"
        style={{
          backgroundImage: 'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)',
          backgroundSize: `${24 * view.zoom}px ${24 * view.zoom}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
        }}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const dx = e.clientX - drag.current.x;
          const dy = e.clientY - drag.current.y;
          drag.current = { x: e.clientX, y: e.clientY };
          setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
          {zones.map((z) => (
            <div
              key={z.id}
              className="absolute rounded-2xl border border-dashed"
              style={{ left: z.x, top: z.y, width: z.width, height: z.height, borderColor: z.color || '#475569', background: `${z.color || '#475569'}14` }}
            >
              <div className="px-3 py-1.5 text-xs font-bold" style={{ color: z.color || '#94a3b8' }}>{z.title}</div>
            </div>
          ))}

          <svg className="absolute top-0 left-0 overflow-visible pointer-events-none" width={1} height={1}>
            {connections.map((conn) => {
              const a = cardById.get(conn.fromCardId);
              const b = cardById.get(conn.toCardId);
              if (!a || !b) return null;
              const { path, midPoint } = computeBezierPath(getPortCoordinates(a, conn.fromPort), conn.fromPort, getPortCoordinates(b, conn.toPort), conn.toPort);
              return (
                <g key={conn.id}>
                  <path d={path} fill="none" stroke={conn.color || '#06b6d4'} strokeWidth={2.5} strokeDasharray={conn.style === 'dashed' ? '6 6' : undefined} opacity={0.85} />
                  {conn.label && (
                    <text x={midPoint.x} y={midPoint.y - 6} textAnchor="middle" fontSize={11} fill="#cbd5e1">{conn.label}</text>
                  )}
                </g>
              );
            })}
          </svg>

          {[...cards]
            .sort((p, q) => (p.zIndex || 0) - (q.zIndex || 0))
            .map((card) => {
              const bare = card.type === 'sticky' || card.type === 'text';
              return (
                <div
                  key={card.id}
                  className={`absolute overflow-hidden ${bare ? 'rounded-lg shadow-xl' : 'rounded-2xl border shadow-xl bg-[#1e2029]'}`}
                  style={{ left: card.x, top: card.y, width: card.width, height: card.height, borderColor: CARD_BORDER[card.color] || CARD_BORDER.default }}
                >
                  <CardBody
                    card={card}
                    onOpenBoard={(c) => setCrumbs((cr) => [...cr, { id: c.id, title: c.title }])}
                  />
                </div>
              );
            })}
        </div>

        <div className="absolute bottom-4 right-4 flex items-center gap-1 p-1 rounded-xl bg-black/70 border border-white/10 backdrop-blur-md" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => zoomBy(0.8)} className="p-2 rounded-lg hover:bg-white/10" title="Diminuir zoom"><Minus className="w-4 h-4" /></button>
          <span className="text-[11px] font-mono w-10 text-center text-neutral-300">{Math.round(view.zoom * 100)}%</span>
          <button type="button" onClick={() => zoomBy(1.25)} className="p-2 rounded-lg hover:bg-white/10" title="Aumentar zoom"><Plus className="w-4 h-4" /></button>
          <button type="button" onClick={fit} className="p-2 rounded-lg hover:bg-white/10" title="Ajustar ao conteúdo"><Maximize2 className="w-4 h-4" /></button>
        </div>

        {cards.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-neutral-500 pointer-events-none">Este quadro está vazio.</div>
        )}
      </div>
    </div>
  );
};
