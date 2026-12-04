import { memo, useMemo } from "react";
import { cornerOffset, pips, tileCenter } from "../engine/board";
import { RESOURCE_NAME, TERRAIN_NAME } from "../engine/terms";
import type { Board as BoardData, Building, GameState, Terrain } from "../engine/types";
import { PLAYER_COLORS, RESOURCE_COLOR, TERRAIN_GRADIENT } from "./theme";

export const S = 64;

export interface Highlights {
  vertices?: number[];
  edges?: number[];
  tiles?: number[];
}

interface Props {
  state: GameState;
  highlights: Highlights;
  /** Tiles that just produced, for the pulse. */
  hitTiles: number[];
  hitKey: number;
  /** Fly resource sparks from the producing tiles (only just after a roll). */
  sparks?: boolean;
  onVertex?: (v: number) => void;
  onEdge?: (e: number) => void;
  onTile?: (t: number) => void;
  /** A spot picked on a touch screen, waiting for confirmation. */
  selected?: { kind: "vertex" | "edge" | "tile"; id: number } | null;
  /** Bigger hit areas for fingers. */
  touch?: boolean;
}

function roundedHex(cx: number, cy: number, radius: number, corner: number): string {
  const pts = Array.from({ length: 6 }, (_, i) => {
    const o = cornerOffset(i);
    return { x: cx + o.x * radius, y: cy + o.y * radius };
  });
  let d = "";
  for (let i = 0; i < 6; i++) {
    const p = pts[i];
    const prev = pts[(i + 5) % 6];
    const next = pts[(i + 1) % 6];
    const toPrev = { x: prev.x - p.x, y: prev.y - p.y };
    const toNext = { x: next.x - p.x, y: next.y - p.y };
    const len = Math.hypot(toPrev.x, toPrev.y);
    const a = { x: p.x + (toPrev.x / len) * corner, y: p.y + (toPrev.y / len) * corner };
    const b = { x: p.x + (toNext.x / len) * corner, y: p.y + (toNext.y / len) * corner };
    d += `${i === 0 ? "M" : "L"}${a.x.toFixed(2)},${a.y.toFixed(2)} Q${p.x.toFixed(2)},${p.y.toFixed(2)} ${b.x.toFixed(2)},${b.y.toFixed(2)} `;
  }
  return d + "Z";
}

export function TerrainIcon({ terrain }: { terrain: Terrain }) {
  const stroke = "rgba(255,255,255,0.55)";
  const fill = "rgba(255,255,255,0.16)";
  switch (terrain) {
    case "wood":
      return (
        <g stroke={stroke} strokeWidth={1.6} strokeLinejoin="round" fill={fill}>
          <path d="M-14 6 L-8 -8 L-2 6 Z" />
          <path d="M-4 6 L3 -12 L10 6 Z" />
          <path d="M8 6 L13 -4 L18 6 Z" />
          <path d="M-18 9 Q0 5 20 9" fill="none" />
        </g>
      );
    case "stone":
      return (
        <g stroke={stroke} strokeWidth={1.6} fill={fill} strokeLinecap="round">
          <path d="M-13 8 V-1 Q-13 -11 0 -11 Q13 -11 13 -1 V8 Z" />
          <path d="M-5 8 V2 Q-5 -3 0 -3 Q5 -3 5 2 V8" fill="rgba(255,180,120,0.45)" />
          <path d="M-13 1 H-7 M7 1 H13 M-10 -6 H-4 M4 -6 H10" fill="none" />
        </g>
      );
    case "silk":
      return (
        <g stroke={stroke} strokeWidth={1.5} fill={fill}>
          <path d="M0 -6 Q-16 -18 -17 -4 Q-16 4 0 0 Z" />
          <path d="M0 -6 Q16 -18 17 -4 Q16 4 0 0 Z" />
          <path d="M0 0 Q-11 2 -10 9 Q-4 10 0 3 Z" />
          <path d="M0 0 Q11 2 10 9 Q4 10 0 3 Z" />
          <path d="M0 -8 V8 M0 -8 L-4 -13 M0 -8 L4 -13" fill="none" strokeLinecap="round" />
        </g>
      );
    case "grain":
      return (
        <g stroke={stroke} strokeWidth={1.5} fill="rgba(255,236,170,0.4)" strokeLinecap="round">
          {[-9, 0, 9].map((x) => (
            <g key={x} transform={`translate(${x},0)`}>
              <path d="M0 10 V-10" fill="none" />
              <ellipse cx={-2.6} cy={-6} rx={2.2} ry={3.6} transform="rotate(-25 -2.6 -6)" />
              <ellipse cx={2.6} cy={-6} rx={2.2} ry={3.6} transform="rotate(25 2.6 -6)" />
              <ellipse cx={-2.6} cy={0} rx={2.2} ry={3.6} transform="rotate(-25 -2.6 0)" />
              <ellipse cx={2.6} cy={0} rx={2.2} ry={3.6} transform="rotate(25 2.6 0)" />
              <ellipse cx={0} cy={-11} rx={1.8} ry={3} />
            </g>
          ))}
        </g>
      );
    case "silver":
      return (
        <g stroke={stroke} strokeWidth={1.6} strokeLinejoin="round" fill={fill}>
          <path d="M-18 9 L-6 -9 L1 1 L6 -5 L18 9 Z" />
          <path d="M-6 -9 L-9 -4 L-6 -5 L-3 -3 Z" fill="rgba(255,255,255,0.5)" stroke="none" />
          <path d="M11 -16 L12.4 -12.4 L16 -11 L12.4 -9.6 L11 -6 L9.6 -9.6 L6 -11 L9.6 -12.4 Z" fill="#e8f0ff" stroke="none" />
        </g>
      );
    case "ash":
      return (
        <g stroke="rgba(255,110,80,0.6)" strokeWidth={1.4} fill="none" strokeLinecap="round">
          <path d="M-16 4 L-8 0 L-4 6 L4 1 L10 5 L17 -1" />
          <path d="M-8 0 L-10 -7 M4 1 L6 -8" />
        </g>
      );
  }
}

function NumberToken({ n }: { n: number }) {
  const red = n === 6 || n === 8;
  const dots = pips(n);
  return (
    <g className="token">
      <circle r={18.5} fill="url(#tokenFill)" stroke={red ? "rgba(255,84,104,0.65)" : "rgba(255,255,255,0.14)"} strokeWidth={1.4} />
      <text
        y={4}
        textAnchor="middle"
        className="token-num"
        fill={red ? "#ff5a6e" : "#f4ece6"}
        filter={red ? "url(#redGlow)" : undefined}
      >
        {n}
      </text>
      <g fill={red ? "#ff5a6e" : "rgba(244,236,230,0.6)"}>
        {Array.from({ length: dots }, (_, i) => (
          <circle key={i} cx={(i - (dots - 1) / 2) * 3.6} cy={11.5} r={1.2} />
        ))}
      </g>
    </g>
  );
}

function Lantern({ b, x, y }: { b: Building; x: number; y: number }) {
  const color = PLAYER_COLORS[b.owner];
  if (b.kind === "beacon") {
    return (
      <g transform={`translate(${x},${y}) scale(1.3)`}>
      <g className="piece beacon">
        <circle r={40} fill={`url(#halo${b.owner})`} className="halo pulse" />
        <path d="M-10 12 V-8 Q-10 -12 -6 -12 H6 Q10 -12 10 -8 V12 Q10 14 8 14 H-8 Q-10 14 -10 12 Z" fill={color} stroke="#140508" strokeWidth={2} />
        <path d="M-12 -11 L0 -22 L12 -11 Z" fill={color} stroke="#140508" strokeWidth={2} strokeLinejoin="round" />
        <rect x={-4.5} y={-8} width={9} height={8} rx={2.5} fill="#fff4cf" />
        <rect x={-4.5} y={3} width={9} height={6} rx={2} fill="rgba(255,244,207,0.7)" />
        <circle cy={-22} r={2.4} fill="#fff4cf" />
      </g>
      </g>
    );
  }
  return (
    <g transform={`translate(${x},${y}) scale(1.3)`}>
    <g className="piece lantern">
      <circle r={30} fill={`url(#halo${b.owner})`} className="halo" />
      <path d="M-7.5 9 V-3 Q-7.5 -6 -4.5 -6 H4.5 Q7.5 -6 7.5 -3 V9 Q7.5 10.5 6 10.5 H-6 Q-7.5 10.5 -7.5 9 Z" fill={color} stroke="#140508" strokeWidth={2} />
      <path d="M-9 -5 L0 -13 L9 -5 Z" fill={color} stroke="#140508" strokeWidth={2} strokeLinejoin="round" />
      <rect x={-3.5} y={-2.5} width={7} height={8} rx={2.2} fill="#fff4cf" />
    </g>
    </g>
  );
}

function Fog({ x, y }: { x: number; y: number }) {
  return (
    <g style={{ transform: `translate(${x}px,${y}px)` }} className="fog" pointerEvents="none">
      <circle r={52} fill="url(#fogFill)" />
      <g filter="url(#fogBlur)" className="fog-drift">
        <circle cx={-16} cy={-6} r={20} fill="rgba(200,190,215,0.55)" />
        <circle cx={14} cy={-10} r={18} fill="rgba(180,170,200,0.5)" />
        <circle cx={2} cy={10} r={22} fill="rgba(160,150,185,0.5)" />
      </g>
      <g className="fog-eyes">
        <ellipse cx={-7} cy={-2} rx={3.4} ry={2} fill="#ff6274" />
        <ellipse cx={7} cy={-2} rx={3.4} ry={2} fill="#ff6274" />
      </g>
    </g>
  );
}

function HarborBadge({ board, edge, kind }: { board: BoardData; edge: number; kind: BoardData["harbors"][number]["kind"] }) {
  const e = board.edges[edge];
  const a = board.vertices[e.a];
  const b = board.vertices[e.b];
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const len = Math.hypot(mx, my);
  const hx = (mx + (mx / len) * 0.62) * S;
  const hy = (my + (my / len) * 0.62) * S;
  const color = kind === "any" ? "#e9dfd6" : RESOURCE_COLOR[kind];
  return (
    <g className="harbor">
      <path d={`M${a.x * S},${a.y * S} L${hx},${hy} L${b.x * S},${b.y * S}`} fill="none" stroke="rgba(233,223,214,0.28)" strokeWidth={3} strokeLinecap="round" strokeDasharray="1 6" />
      <circle cx={hx} cy={hy} r={17} fill="#120a0e" stroke={color} strokeWidth={2} opacity={0.95} />
      <text x={hx} y={hy + (kind === "any" ? 4 : 1)} textAnchor="middle" className="harbor-text" fill={color}>
        {kind === "any" ? "3:1" : "2:1"}
      </text>
      {kind !== "any" && (
        <text x={hx} y={hy + 10} textAnchor="middle" className="harbor-sub" fill={color}>
          {RESOURCE_NAME[kind].slice(0, 5)}
        </text>
      )}
      <title>{kind === "any" ? "Ferry: trade 3 of a kind for 1" : `Ferry: trade 2 ${RESOURCE_NAME[kind]} for 1`}</title>
    </g>
  );
}

function BoardImpl({ state, highlights, hitTiles, hitKey, sparks, onVertex, onEdge, onTile, selected, touch }: Props) {
  const { board } = state;
  const hv = useMemo(() => new Set(highlights.vertices ?? []), [highlights.vertices]);
  const he = useMemo(() => new Set(highlights.edges ?? []), [highlights.edges]);
  const ht = useMemo(() => new Set(highlights.tiles ?? []), [highlights.tiles]);
  const hits = useMemo(() => new Set(hitTiles), [hitTiles]);

  const tilePaths = useMemo(
    () =>
      board.tiles.map((t) => {
        const c = tileCenter(t.q, t.r);
        return { cx: c.x * S, cy: c.y * S, d: roundedHex(c.x * S, c.y * S, S * 0.95, 10), inner: roundedHex(c.x * S, c.y * S, S * 0.83, 9) };
      }),
    [board]
  );
  const seaPath = useMemo(() => {
    const r = S * 4.95;
    const pts = Array.from({ length: 6 }, (_, i) => {
      const angle = (Math.PI / 180) * (60 * i);
      return `${(Math.cos(angle) * r).toFixed(1)},${(Math.sin(angle) * r).toFixed(1)}`;
    });
    return `M${pts.join(" L")} Z`;
  }, []);

  const fogTile = board.tiles[state.fogTile];
  const fogC = tileCenter(fogTile.q, fogTile.r);

  return (
    <svg className="board" viewBox="-330 -310 660 620" role="img" aria-label="Lanternfall board">
      <defs>
        <radialGradient id="seaFill" cx="50%" cy="45%" r="60%">
          <stop offset="0%" stopColor="#1d0d16" />
          <stop offset="70%" stopColor="#0d060b" />
          <stop offset="100%" stopColor="#070306" />
        </radialGradient>
        <radialGradient id="tokenFill" cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#2a1a20" />
          <stop offset="100%" stopColor="#0e070a" />
        </radialGradient>
        <radialGradient id="fogFill">
          <stop offset="0%" stopColor="rgba(20,10,20,0.75)" />
          <stop offset="100%" stopColor="rgba(20,10,20,0)" />
        </radialGradient>
        {Object.entries(TERRAIN_GRADIENT).map(([k, [a, b]]) => (
          <linearGradient key={k} id={`terrain-${k}`} x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0%" stopColor={a} />
            <stop offset="100%" stopColor={b} />
          </linearGradient>
        ))}
        {PLAYER_COLORS.map((c, i) => (
          <radialGradient key={i} id={`halo${i}`}>
            <stop offset="0%" stopColor={c} stopOpacity={0.95} />
            <stop offset="40%" stopColor={c} stopOpacity={0.38} />
            <stop offset="100%" stopColor={c} stopOpacity={0} />
          </radialGradient>
        ))}
        <radialGradient id="tileLight" cx="35%" cy="20%" r="75%">
          <stop offset="0%" stopColor="rgba(255,240,220,0.22)" />
          <stop offset="60%" stopColor="rgba(255,240,220,0)" />
        </radialGradient>
        <linearGradient id="bevel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(255,255,255,0.35)" />
          <stop offset="45%" stopColor="rgba(255,255,255,0.04)" />
          <stop offset="100%" stopColor="rgba(0,0,0,0.35)" />
        </linearGradient>
        <filter id="tileShadow" x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="5" stdDeviation="5" floodColor="#000" floodOpacity="0.6" />
        </filter>
        <filter id="redGlow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="1.6" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="roadGlow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
        <filter id="fogBlur" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>

      <path d={seaPath} fill="url(#seaFill)" stroke="rgba(255,77,94,0.18)" strokeWidth={2} className="sea" />
      <path d={seaPath} fill="none" stroke="rgba(255,77,94,0.08)" strokeWidth={14} transform="scale(1.02)" />

      {board.harbors.map((h) => (
        <HarborBadge key={h.edge} board={board} edge={h.edge} kind={h.kind} />
      ))}

      <g className="tiles">
        {board.tiles.map((t, i) => {
          const { cx, cy, d, inner } = tilePaths[i];
          const isHit = hits.has(t.id);
          const clickable = ht.has(t.id);
          return (
            <g
              key={t.id}
              className={`tile ${clickable ? "tile-target" : ""} ${t.id === state.fogTile ? "tile-fogged" : ""}`}
              onClick={clickable ? () => onTile?.(t.id) : undefined}
            >
              <path d={d} fill={`url(#terrain-${t.terrain})`} filter="url(#tileShadow)" />
              <path d={d} fill="url(#bevel)" opacity={0.55} />
              <path d={inner} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={1.2} />
              {isHit && <path key={`hit-${hitKey}`} d={d} className="tile-hit" fill="none" stroke="#fff4cf" strokeWidth={4} />}
              {clickable && <path d={d} className="tile-ring" fill="rgba(255,77,94,0.08)" stroke="#ff4d5e" strokeWidth={3} />}
              <path d={d} fill="url(#tileLight)" opacity={0.9} />
              <g transform={`translate(${cx},${cy - 32}) scale(1.2)`}>
                <TerrainIcon terrain={t.terrain} />
              </g>
              {t.number !== null && (
                <g transform={`translate(${cx},${cy + 6})`}>
                  <NumberToken n={t.number} />
                </g>
              )}
              <title>
                {TERRAIN_NAME[t.terrain]}
                {t.number ? ` · ${t.number}` : ""}
              </title>
            </g>
          );
        })}
      </g>

      <Fog x={fogC.x * S} y={fogC.y * S + 4} />

      <g className="roads">
        {board.edges.map((e) => {
          const owner = state.roads[e.id];
          if (owner === null) return null;
          const a = board.vertices[e.a];
          const b = board.vertices[e.b];
          const x1 = (a.x + (b.x - a.x) * 0.16) * S;
          const y1 = (a.y + (b.y - a.y) * 0.16) * S;
          const x2 = (b.x + (a.x - b.x) * 0.16) * S;
          const y2 = (b.y + (a.y - b.y) * 0.16) * S;
          const color = PLAYER_COLORS[owner];
          return (
            <g key={e.id} className="road">
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={10} strokeLinecap="round" filter="url(#roadGlow)" opacity={0.6} />
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#120508" strokeWidth={11} strokeLinecap="round" />
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={7} strokeLinecap="round" />
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(255,255,255,0.35)" strokeWidth={2} strokeLinecap="round" transform="translate(0,-1.5)" />
            </g>
          );
        })}
      </g>

      <g className="edge-targets">
        {[...he].map((id) => {
          const e = board.edges[id];
          const a = board.vertices[e.a];
          const b = board.vertices[e.b];
          return (
            <g key={id} className="edge-target" onClick={() => onEdge?.(id)}>
              <line x1={a.x * S} y1={a.y * S} x2={b.x * S} y2={b.y * S} stroke="transparent" strokeWidth={touch ? 34 : 20} />
              <line
                x1={(a.x + (b.x - a.x) * 0.2) * S}
                y1={(a.y + (b.y - a.y) * 0.2) * S}
                x2={(b.x + (a.x - b.x) * 0.2) * S}
                y2={(b.y + (a.y - b.y) * 0.2) * S}
                className="edge-hint"
              />
            </g>
          );
        })}
      </g>

      <g className="pieces">
        {state.buildings.map((b, v) =>
          b ? <Lantern key={v} b={b} x={board.vertices[v].x * S} y={board.vertices[v].y * S} /> : null
        )}
      </g>

      <g className="sparks" pointerEvents="none">
        {sparks && hitTiles.flatMap((tid) => {
          const tile = board.tiles[tid];
          if (tile.terrain === "ash") return [];
          const c = tileCenter(tile.q, tile.r);
          return tile.vertices.flatMap((v, vi) => {
            const b = state.buildings[v];
            if (!b) return [];
            const vert = board.vertices[v];
            const dx = (c.x - vert.x) * S;
            const dy = (c.y - vert.y) * S;
            return Array.from({ length: b.kind === "beacon" ? 2 : 1 }, (_, k) => (
              <g key={`${hitKey}-${tid}-${v}-${k}`} transform={`translate(${vert.x * S},${vert.y * S})`}>
                <circle
                  r={5}
                  className="spark"
                  fill={RESOURCE_COLOR[tile.terrain as keyof typeof RESOURCE_COLOR]}
                  style={{ ["--dx" as string]: `${dx}px`, ["--dy" as string]: `${dy}px`, animationDelay: `${0.15 + vi * 0.06 + k * 0.14}s` }}
                />
              </g>
            ));
          });
        })}
      </g>

      <g className="vertex-targets">
        {[...hv].map((id) => {
          const v = board.vertices[id];
          return (
            <g key={id} className="vertex-target" transform={`translate(${v.x * S},${v.y * S})`} onClick={() => onVertex?.(id)}>
              <circle r={touch ? 26 : 17} fill="transparent" />
              <circle r={touch ? 10 : 8.5} className="vertex-hint" />
            </g>
          );
        })}
      </g>

      {selected && <SelectionMark board={board} sel={selected} tilePath={selected.kind === "tile" ? tilePaths[selected.id]?.d : undefined} />}
    </svg>
  );
}

function SelectionMark({ board, sel, tilePath }: { board: BoardData; sel: { kind: "vertex" | "edge" | "tile"; id: number }; tilePath?: string }) {
  if (sel.kind === "tile" && tilePath) {
    return <path d={tilePath} className="sel-mark sel-tile" fill="rgba(255,244,207,0.12)" stroke="#fff4cf" strokeWidth={5} pointerEvents="none" />;
  }
  if (sel.kind === "edge") {
    const e = board.edges[sel.id];
    const a = board.vertices[e.a];
    const b = board.vertices[e.b];
    return (
      <line
        x1={(a.x + (b.x - a.x) * 0.16) * S}
        y1={(a.y + (b.y - a.y) * 0.16) * S}
        x2={(b.x + (a.x - b.x) * 0.16) * S}
        y2={(b.y + (a.y - b.y) * 0.16) * S}
        className="sel-mark"
        stroke="#fff4cf"
        strokeWidth={10}
        strokeLinecap="round"
        pointerEvents="none"
      />
    );
  }
  const v = board.vertices[sel.id];
  return (
    <g transform={`translate(${v.x * S},${v.y * S})`} pointerEvents="none">
      <circle r={16} className="sel-mark" fill="rgba(255,244,207,0.35)" stroke="#fff4cf" strokeWidth={3} />
    </g>
  );
}

export const Board = memo(BoardImpl);
