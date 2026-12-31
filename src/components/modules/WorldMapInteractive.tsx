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
 * celular fraco). Busca e zoom ficam ACIMA do mapa (nunca tampando a
 * geografia, correção 31/12 após print do celular) e a legenda abaixo;
 * hover mostra o país, clique aproxima e revela estados (Brasil com
 * malha real do IBGE já embutida), arrastar/pinça para navegar e
 * alfinetes vermelhos nas cidades com venda/lead.
 */
export interface WorldMapPin {
  key: string; city: string; region?: string; country: string;
  total: number; x: number; y: number; detail?: string;
}

const W = 720, H = 360, MIN = 1, MAX = 8;
// Rótulos sempre visíveis na visão-múndi: só os grandes, legíveis no
// celular sem sobrepor (como no preview aprovado). Os demais aparecem
// ao aproximar (zoom >= 1.5) ou passar o mouse/tocar.
// Rótulos exatamente como no preview opção 2 aprovado: grandes em
// destaque, médios detalhados e cidades com pontinho.
const MAJOR_LABELS = new Set([
  "Canadá", "Estados Unidos", "México", "Brasil", "Argentina",
  "Groenlândia", "Rússia", "China", "Índia", "Austrália",
]);
const MEDIUM_LABELS = new Set([
  "Colômbia", "Peru", "França", "Espanha", "Turquia", "Irã",
  "Paquistão", "Argélia", "Egito", "Arábia Saudita", "Nigéria",
  "Etiópia", "Indonésia", "Madagascar", "Japão", "Nova Zelândia",
]);
const CITY_LABELS = [
  { name: "Nova York", lat: 40.7, lng: -74 },
  { name: "Buenos Aires", lat: -34.6, lng: -58.4 },
  { name: "Londres", lat: 51.5, lng: -0.1 },
  { name: "Tóquio", lat: 35.7, lng: 139.7 },
  { name: "Sydney", lat: -33.9, lng: 151.2 },
];
const OCEAN_LABELS = [
  { lines: ["OCEANO", "PACÍFICO"], x: 82, y: 232 },
  { lines: ["OCEANO", "ATLÂNTICO"], x: 300, y: 216 },
  { lines: ["OCEANO", "ÍNDICO"], x: 492, y: 240 },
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
  const [selectedState, setSelectedState] = useState<string | null>(null);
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
  const reset = () => {
    setSelected(null); setSelectedState(null);
    setView({ scale: 1, x: 0, y: 0 });
  };
  // Tocar num estado do Brasil: ele fica azul e o zoom aproxima nele.
  const focusState = (uf: string, path: string) => {
    const nums = path.match(/-?\d+\.?\d*/g)?.map(Number) ?? [];
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const x = 211.8 + nums[i] * 0.203, y = 169.1 + nums[i + 1] * 0.2;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    const scale = clamp(Math.min(W / Math.max(maxX - minX, 8), H / Math.max(maxY - minY, 8)) * 0.72, 2.4, MAX);
    setSelectedState(uf); setSelected("Brasil"); setHover("Brasil");
    setView(clampView({
      scale,
      x: W / 2 - ((minX + maxX) / 2) * scale,
      y: H / 2 - ((minY + maxY) / 2) * scale,
    }));
  };

  // O SVG usa preserveAspectRatio="slice" (mapa maior, corta só oceano
  // das bordas): converter o toque levando em conta escala e corte.
  const toSvg = (e: React.PointerEvent | React.WheelEvent) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: W / 2, y: H / 2 };
    const s = Math.max(rect.width / W, rect.height / H);
    return {
      x: (e.clientX - rect.left - (rect.width - W * s) / 2) / s,
      y: (e.clientY - rect.top - (rect.height - H * s) / 2) / s,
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

  const showStates = view.scale > 2.2;
  const inv = 1 / view.scale;

  return (
    <div className="wmap">
      <div className="wmap-stage">
      <div className="wmap-toolbar">
        <div className="wmap-search">
          <span className="wmap-search-icon" aria-hidden="true">⌕</span>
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
        <div className="wmap-zoom" aria-label="Zoom do mapa">
          <button type="button" aria-label="Aumentar zoom"
            onClick={() => zoomAt(1.4)}>+</button>
          <button type="button" aria-label="Diminuir zoom"
            onClick={() => zoomAt(1 / 1.4)}>−</button>
          <button type="button" aria-label="Voltar ao mapa-múndi"
            onClick={reset}>◎</button>
        </div>
      </div>

      <svg ref={svgRef} viewBox={WORLD_MAP_VIEWBOX} preserveAspectRatio="xMidYMid slice" role="img"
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
            <stop offset="0%" stopColor="#e8f2fa" />
            <stop offset="55%" stopColor="#ddebf7" />
            <stop offset="100%" stopColor="#d4e6f4" />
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
          {WORLD_OUTLINE_PATHS.map((d, i) => (
            <path key={i} d={d} className="wmap-land" vectorEffect="non-scaling-stroke" />
          ))}
          {WORLD_BORDER_PATHS.map((d, i) => (
            <path key={`b${i}`} d={d} className="wmap-border" vectorEffect="non-scaling-stroke" />
          ))}

          {view.scale < 2.2 && OCEAN_LABELS.map((o) => (
            <text key={o.lines[1]} x={o.x} y={o.y} textAnchor="middle"
              fontSize={7.5 * inv} className="wmap-ocean-label">
              <tspan x={o.x} dy={0}>{o.lines[0]}</tspan>
              <tspan x={o.x} dy={9 * inv}>{o.lines[1]}</tspan>
            </text>
          ))}

          {(
            <g transform="translate(211.8 169.1) scale(0.203 0.2)" className="wmap-states">
              {BRAZIL_STATE_SHAPES.map((s) => (
                <path key={s.uf} d={s.path}
                  className={`wmap-state${selectedState === s.uf ? " is-selected" : ""}`}
                  role="button" tabIndex={0}
                  aria-label={`Selecionar ${s.name} (${s.uf})`}
                  aria-pressed={selectedState === s.uf}
                  onClick={() => { if (moved.current < 6) focusState(s.uf, s.path); }}
                  onKeyDown={(e) => { if (e.key === "Enter") focusState(s.uf, s.path); }}>
                  <title>{s.name} ({s.uf})</title>
                </path>
              ))}
              {showStates && BRAZIL_STATE_SHAPES.map((s) => (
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
                {(active || view.scale >= 1.5 || MAJOR_LABELS.has(c.name) || MEDIUM_LABELS.has(c.name)) && (
                  <text x={p.x} y={p.y} textAnchor="middle"
                    fontSize={(MAJOR_LABELS.has(c.name) ? 13 : MEDIUM_LABELS.has(c.name) ? 8 : 10) * inv}
                    className={`wmap-country-label${MAJOR_LABELS.has(c.name) ? " is-major" : ""}`}>
                    {c.name}
                  </text>
                )}
              </g>
            );
          })}

          {view.scale < 2.2 && CITY_LABELS.map((c) => {
            const p = projectWorld(c.lat, c.lng);
            return (
              <g key={c.name} className="wmap-city">
                <circle cx={p.x} cy={p.y} r={1.6 * inv} className="wmap-city-dot" />
                <text x={p.x + 4 * inv} y={p.y + 2.5 * inv}
                  fontSize={7 * inv} className="wmap-city-label">{c.name}</text>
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
      <div className="wmap-foot">
        <p className="wmap-legend">
          <span className="wmap-legend-pin" aria-hidden="true" />
          Cidade com lead ou venda
        </p>
        {(hover ?? selected) && (
          <p className="wmap-chip" role="status" aria-live="polite">
            {selectedState ? `${selectedState} · Brasil` : hover ?? selected}
          </p>
        )}
      </div>
      {activePin && (
        <div className="wmap-pin-card is-overlay" role="status">
          <div>
            <strong>{activePin.city}{activePin.region ? `/${activePin.region}` : ""}</strong>
            <span>{activePin.detail ?? `${activePin.total} ${activePin.total === 1 ? "registro" : "registros"} · ${activePin.country}`}</span>
          </div>
          <button type="button" aria-label="Fechar cartão da cidade"
            onClick={() => setActivePin(null)}>×</button>
        </div>
      )}
      </div>
    </div>
  );
}
