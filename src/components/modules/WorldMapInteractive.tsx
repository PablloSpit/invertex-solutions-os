"use client";
import { useMemo, useRef, useState } from "react";
import {
  WORLD_BORDER_PATHS, WORLD_COUNTRY_LABELS, WORLD_MAP_VIEWBOX,
  WORLD_OUTLINE_PATHS, projectWorld,
} from "@/lib/domain/world-map";
import { BRAZIL_STATE_SHAPES } from "@/lib/domain/brazil-map";

/**
 * Mapa-múndi interativo (Dashboard e Hoje) — opção 2 aprovada pelo
 * Pabllo em 31/12/2026: claro profissional, branco e azul InVertex,
 * simples e detalhado estilo Google Maps (sem tile/CDN, fluido em
 * celular fraco). Busca sobreposta, zoom vertical, legenda em pílula,
 * hover mostra o país, clique aproxima e revela estados (Brasil com
 * malha real do IBGE já embutida), arrastar/pinça para navegar e
 * alfinetes vermelhos nas cidades com venda/lead.
 */
export interface WorldMapPin {
  key: string; city: string; region?: string; country: string;
  total: number; x: number; y: number; detail?: string;
}

const W = 720, H = 360, MIN = 1, MAX = 8;
// Rótulos sempre visíveis na visão-múndi (como no preview aprovado);
// os demais aparecem ao aproximar ou passar o mouse.
const MAJOR_LABELS = new Set([
  "Canadá", "Estados Unidos", "México", "Brasil", "Argentina", "Peru",
  "Colômbia", "Groenlândia", "Rússia", "China", "Índia", "Austrália",
  "Argélia", "Egito", "Nigéria", "Etiópia", "Indonésia", "França",
  "Espanha", "Turquia", "Arábia Saudita", "Paquistão", "Japão",
]);
const OCEAN_LABELS = [
  { name: "OCEANO PACÍFICO", x: 62, y: 232 },
  { name: "OCEANO ATLÂNTICO", x: 292, y: 196 },
  { name: "OCEANO ÍNDICO", x: 478, y: 252 },
];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function WorldMapInteractive({ pins, ariaLabel }: {
  pins: WorldMapPin[]; ariaLabel: string;
}) {
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const [hover, setHover] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [dragging, setDragging] = useState(false);
  const [activePin, setActivePin] = useState<WorldMapPin | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);
  const svgRef = useRef<SVGSVGElement>(null);

  const clampView = (v: typeof view) => {
    const scale = clamp(v.scale, MIN, MAX);
    return {
      scale,
      x: clamp(v.x, W - W * scale, 0),
      y: clamp(v.y, H - H * scale, 0),
    };
  };
  const zoomAt = (factor: number, cx = W / 2, cy = H / 2) =>
    setView((v) => {
      const scale = clamp(v.scale * factor, MIN, MAX);
      const k = scale / v.scale;
      return clampView({ scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k });
    });
  const focusCountry = (name: string, lat: number, lng: number) => {
    const p = projectWorld(lat, lng);
    const scale = name === "Brasil" ? 4.6 : 3.2;
    setSelected(name); setHover(name);
    setView(clampView({ scale, x: W / 2 - p.x * scale, y: H / 2 - p.y * scale }));
  };
  const reset = () => { setSelected(null); setView({ scale: 1, x: 0, y: 0 }); };

  const toSvg = (e: React.PointerEvent | React.WheelEvent) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: W / 2, y: H / 2 };
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    };
  };

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const countries = WORLD_COUNTRY_LABELS
      .filter((c) => c.name.toLowerCase().includes(q))
      .map((c) => ({ key: `pais-${c.name}`, label: c.name, run: () => focusCountry(c.name, c.lat, c.lng) }));
    const cities = pins
      .filter((pin) => `${pin.city} ${pin.region ?? ""} ${pin.country}`.toLowerCase().includes(q))
      .map((pin) => ({
        key: `cidade-${pin.key}`,
        label: `${pin.city}${pin.region ? `/${pin.region}` : ""} · ${pin.country}`,
        run: () => {
          setActivePin(pin);
          const scale = 4.6;
          setView(clampView({ scale, x: W / 2 - pin.x * scale, y: H / 2 - pin.y * scale }));
        },
      }));
    return [...cities, ...countries].slice(0, 6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, pins]);

  const showStates = selected === "Brasil" && view.scale > 2.2;
  const inv = 1 / view.scale;

  return (
    <div className="wmap">
      <div className="wmap-toolbar">
        <div className="wmap-search">
          <input value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar país ou cidade" aria-label="Buscar país ou cidade no mapa" />
          {matches.length > 0 && (
            <ul className="wmap-results">
              {matches.map((c) => (
                <li key={c.key}>
                  <button type="button" onClick={() => {
                    c.run(); setQuery("");
                  }}>{c.label}</button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {(hover ?? selected) && (
          <p className="wmap-chip" role="status" aria-live="polite">
            {hover ?? selected}
          </p>
        )}
        <div className="wmap-zoom" aria-label="Zoom do mapa">
          <button type="button" aria-label="Diminuir zoom"
            onClick={() => zoomAt(1 / 1.4)}>−</button>
          <span>{Math.round(view.scale * 100)}%</span>
          <button type="button" aria-label="Aumentar zoom"
            onClick={() => zoomAt(1.4)}>+</button>
          <button type="button" aria-label="Voltar ao mapa-múndi"
            onClick={reset}>◎</button>
        </div>
      </div>

      <svg ref={svgRef} viewBox={WORLD_MAP_VIEWBOX} role="img"
        aria-label={ariaLabel}
        className={`wmap-svg${dragging ? " is-dragging" : ""}`}
        onWheel={(e) => { const p = toSvg(e); zoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, p.x, p.y); }}
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture?.(e.pointerId);
          pointers.current.set(e.pointerId, toSvg(e)); moved.current = 0;
          setDragging(true);
        }}
        onPointerMove={(e) => {
          const prev = pointers.current.get(e.pointerId);
          if (!prev) return;
          const now = toSvg(e);
          pointers.current.set(e.pointerId, now);
          if (pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            const dist = Math.hypot(a.x - b.x, a.y - b.y);
            const last = (svgRef.current as unknown as { _pinch?: number })._pinch;
            if (last) zoomAt(dist / last, (a.x + b.x) / 2, (a.y + b.y) / 2);
            (svgRef.current as unknown as { _pinch?: number })._pinch = dist;
            moved.current += 10;
            return;
          }
          const dx = now.x - prev.x, dy = now.y - prev.y;
          moved.current += Math.abs(dx) + Math.abs(dy);
          if (view.scale > 1) setView((v) => clampView({ ...v, x: v.x + dx, y: v.y + dy }));
        }}
        onPointerUp={(e) => {
          pointers.current.delete(e.pointerId);
          if (pointers.current.size === 0) setDragging(false);
          (svgRef.current as unknown as { _pinch?: number })._pinch = undefined;
        }}
        onPointerCancel={() => { pointers.current.clear(); setDragging(false); }}
        onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="wmap-ocean" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e3eff9" />
            <stop offset="55%" stopColor="#d7e9f6" />
            <stop offset="100%" stopColor="#cfe3f3" />
          </linearGradient>
          <linearGradient id="wmap-land" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#f4f8fc" />
          </linearGradient>
        </defs>
        <rect width={W} height={H} fill="url(#wmap-ocean)" />
        <g className="wmap-world"
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
            transition: dragging ? "none" : "transform .65s cubic-bezier(.22,1,.36,1)",
          }}>
          {Array.from({ length: 11 }, (_, i) => (
            <line key={`lng${i}`} x1={i * 72} y1={0} x2={i * 72} y2={H}
              className="wmap-graticule" vectorEffect="non-scaling-stroke" />
          ))}
          {Array.from({ length: 5 }, (_, i) => (
            <line key={`lat${i}`} x1={0} y1={(i + 1) * 60} x2={W} y2={(i + 1) * 60}
              className="wmap-graticule" vectorEffect="non-scaling-stroke" />
          ))}
          {WORLD_OUTLINE_PATHS.map((d, i) => (
            <path key={i} d={d} className="wmap-land" vectorEffect="non-scaling-stroke" />
          ))}
          {WORLD_BORDER_PATHS.map((d, i) => (
            <path key={`b${i}`} d={d} className="wmap-border" vectorEffect="non-scaling-stroke" />
          ))}

          {view.scale < 2.2 && OCEAN_LABELS.map((o) => (
            <text key={o.name} x={o.x} y={o.y} textAnchor="middle"
              fontSize={8.5 * inv} className="wmap-ocean-label">{o.name}</text>
          ))}

          {showStates && (
            <g transform="translate(211.8 169.1) scale(0.203 0.2)" className="wmap-states">
              {BRAZIL_STATE_SHAPES.map((s) => (
                <path key={s.uf} d={s.path} className="wmap-state">
                  <title>{s.name} ({s.uf})</title>
                </path>
              ))}
              {BRAZIL_STATE_SHAPES.map((s) => (
                <text key={`t${s.uf}`} x={s.leaderX ?? s.labelX} y={s.leaderY ?? s.labelY}
                  textAnchor="middle" className="wmap-state-label">{s.uf}</text>
              ))}
            </g>
          )}

          {WORLD_COUNTRY_LABELS.map((c) => {
            const p = projectWorld(c.lat, c.lng);
            const active = hover === c.name || selected === c.name;
            return (
              <g key={c.name}>
                <circle cx={p.x} cy={p.y} r={20 * inv} className="wmap-hit"
                  tabIndex={0} role="button" aria-label={`Aproximar ${c.name}`}
                  onMouseEnter={() => setHover(c.name)}
                  onFocus={() => setHover(c.name)}
                  onClick={() => { if (moved.current < 6) focusCountry(c.name, c.lat, c.lng); }}
                  onKeyDown={(e) => { if (e.key === "Enter") focusCountry(c.name, c.lat, c.lng); }}>
                  <title>{c.name}</title>
                </circle>
                {(active || view.scale >= 1.7 || MAJOR_LABELS.has(c.name)) && (
                  <text x={p.x} y={p.y - 4 * inv} textAnchor="middle"
                    fontSize={(MAJOR_LABELS.has(c.name) ? 13 : 11) * inv}
                    className="wmap-country-label">
                    {c.name}
                  </text>
                )}
              </g>
            );
          })}

          {pins.map((pin) => (
            <g key={pin.key} transform={`translate(${pin.x} ${pin.y}) scale(${inv})`}
              className="wmap-pin" role="button" tabIndex={0}
              aria-label={`${pin.city}${pin.region ? `/${pin.region}` : ""}`}
              onClick={() => { if (moved.current < 6) setActivePin(pin); }}
              onKeyDown={(e) => { if (e.key === "Enter") setActivePin(pin); }}>
              <title>{pin.detail ?? `${pin.city}${pin.region ? ` / ${pin.region}` : ""} · ${pin.country}: ${pin.total}`}</title>
              <circle cx={0} cy={0} r={9} className="wmap-pin-pulse" />
              <ellipse cx={0} cy={1} rx={5} ry={1.8} className="wmap-pin-shadow" />
              <path d="M0 0 C-6 -7 -7 -11 -7 -15 A7 7 0 1 1 7 -15 C7 -11 6 -7 0 0Z"
                className="wmap-pin-body" />
              <circle cx={0} cy={-15} r={3.4} className="wmap-pin-dot" />
              {pin.total > 1 && (
                <text x={0} y={-12.6} textAnchor="middle" className="wmap-pin-total">
                  {pin.total}
                </text>
              )}
            </g>
          ))}
        </g>
      </svg>
      <p className="wmap-legend">
        <span className="wmap-legend-pin" aria-hidden="true" />
        Cidade com lead ou venda
      </p>
      {activePin && (
        <div className="wmap-pin-card" role="status">
          <div>
            <strong>{activePin.city}{activePin.region ? `/${activePin.region}` : ""}</strong>
            <span>{activePin.detail ?? `${activePin.total} ${activePin.total === 1 ? "registro" : "registros"} · ${activePin.country}`}</span>
          </div>
          <button type="button" aria-label="Fechar cartão da cidade"
            onClick={() => setActivePin(null)}>×</button>
        </div>
      )}
    </div>
  );
}
