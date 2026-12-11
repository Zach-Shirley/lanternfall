import { memo, useMemo } from "react";
import { cornerOffset, pips } from "../engine/board";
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
  const outline = "rgba(40,28,14,0.55)";
  switch (terrain) {
    case "wood":
      return (
        <g strokeLinejoin="round">
          {[
            [-11, 3, 0.9],
            [10, 4, 0.85],
            [0, -2, 1.1]
          ].map(([x, y, k], i) => (
            <g key={i} transform={`translate(${x},${y}) scale(${k})`}>
              <rect x={-1.6} y={6} width={3.2} height={5} fill="#6b4423" />
              <path d="M0 -14 L-8 -2 H-4 L-10 7 H10 L4 -2 H8 Z" fill="#1f5e24" stroke={outline} strokeWidth={1} />
            </g>
          ))}
        </g>
      );
    case "brick":
      return (
        <g stroke="#f1d9bd" strokeWidth={1.1} fill="#963c1a">
          {[
            [-19.5, 4],
            [-6.5, 4],
            [6.5, 4],
            [-13, -2.5],
            [0, -2.5],
            [-6.5, -9]
          ].map(([x, y], i) => (
            <rect key={i} x={x} y={y} width={13} height={6.5} rx={0.8} />
          ))}
        </g>
      );
    case "wool":
      return (
        <g transform="translate(0,1)">
          <rect x={-8} y={4} width={2.6} height={7} rx={1} fill="#3b3128" />
          <rect x={4} y={4} width={2.6} height={7} rx={1} fill="#3b3128" />
          <g fill="#fbf8f0" stroke={outline} strokeWidth={0.9}>
            <circle cx={-6} cy={0} r={6} />
            <circle cx={1} cy={-3} r={6.5} />
            <circle cx={6} cy={1} r={6} />
            <circle cx={-1} cy={3} r={6} />
          </g>
          <ellipse cx={12} cy={-3} rx={4} ry={3.2} fill="#3b3128" />
        </g>
      );
    case "grain":
      return (
        <g strokeLinecap="round">
          {[-8, 0, 8].map((x, i) => (
            <g key={x} transform={`translate(${x},${i === 1 ? -2 : 0}) rotate(${(i - 1) * 10})`}>
              <path d="M0 12 V-8" stroke="#9a6d12" strokeWidth={1.4} fill="none" />
              <g fill="#f7dc7a" stroke="#9a6d12" strokeWidth={0.9}>
                {[-6, -1, 4].map((y) => (
                  <g key={y}>
                    <ellipse cx={-2.4} cy={y} rx={2} ry={3.2} transform={`rotate(-25 -2.4 ${y})`} />
                    <ellipse cx={2.4} cy={y} rx={2} ry={3.2} transform={`rotate(25 2.4 ${y})`} />
                  </g>
                ))}
                <ellipse cx={0} cy={-10} rx={1.7} ry={2.8} />
              </g>
            </g>
          ))}
        </g>
      );
    case "ore":
      return (
        <g strokeLinejoin="round">
          <path d="M-20 10 L-7 -10 L2 3 L8 -5 L20 10 Z" fill="#5f656e" stroke={outline} strokeWidth={1} />
          <path d="M-7 -10 L-11.5 -3 L-8.5 -4.5 L-6 -2.5 L-3.5 -4 Z" fill="#fff" />
          <path d="M8 -5 L5.2 -1.2 L7.4 -2 L9 -0.6 L10.6 -2 Z" fill="#fff" />
        </g>
      );
    case "desert":
      return (
        <g strokeLinecap="round" fill="none">
          <path d="M-18 8 Q-8 1 2 8 Q10 3 18 8" stroke="#b89a5a" strokeWidth={1.6} />
          <g fill="#5d9a44" stroke="#3d6e2c" strokeWidth={0.8}>
            <rect x={-2} y={-12} width={4.5} height={18} rx={2.2} />
            <path d="M-2 -2 H-6 Q-7.5 -2 -7.5 -4 V-8 Q-7.5 -9.5 -5.8 -9.5 Q-4.2 -9.5 -4.2 -8 V-5 H-2 Z" />
            <path d="M2.5 0 H6 Q7.5 0 7.5 -2 V-5 Q7.5 -6.5 5.8 -6.5 Q4.2 -6.5 4.2 -5 V-3 H2.5 Z" />
          </g>
        </g>
      );
  }
}

function NumberToken({ n }: { n: number }) {
  const red = n === 6 || n === 8;
  const dots = pips(n);
  const ink = red ? "#c0261c" : "#2b1d10";
  return (
    <g className="token">
      <circle r={17} cy={1.5} fill="rgba(40,25,10,0.35)" />
      <circle r={17} fill="#f7ecd2" stroke="#b79a6a" strokeWidth={1.2} />
      <text y={4} textAnchor="middle" className="token-num" fill={ink}>
        {n}
      </text>
      <g fill={ink}>
        {Array.from({ length: dots }, (_, i) => (
          <circle key={i} cx={(i - (dots - 1) / 2) * 3.6} cy={10.5} r={1.25} />
        ))}
      </g>
    </g>
  );
}

function Piece({ b, x, y }: { b: Building; x: number; y: number }) {
  const color = PLAYER_COLORS[b.owner];
  const edge = "#2a1c10";
  if (b.kind === "city") {
    return (
      <g transform={`translate(${x},${y}) scale(1.2)`}>
        <g className="piece city">
          <path d="M-13 10 V-2 L-6 -9 L1 -2 V-4 H13 V10 Z" fill={color} stroke={edge} strokeWidth={2} strokeLinejoin="round" />
          <path d="M-13 -2 H1" stroke={edge} strokeWidth={1.2} opacity={0.5} />
          <rect x={-8.5} y={2} width={4} height={5} fill="rgba(0,0,0,0.25)" />
          <rect x={5} y={0} width={4} height={4} fill="rgba(0,0,0,0.25)" />
        </g>
      </g>
    );
  }
  return (
    <g transform={`translate(${x},${y}) scale(1.3)`}>
      <g className="piece settlement">
        <path d="M-8 8 V-2 L0 -10 L8 -2 V8 Z" fill={color} stroke={edge} strokeWidth={2} strokeLinejoin="round" />
        <rect x={-2} y={2} width={4} height={6} fill="rgba(0,0,0,0.25)" />
      </g>
    </g>
  );
}

function Robber({ x, y, hopKey }: { x: number; y: number; hopKey: number }) {
  return (
    <g style={{ transform: `translate(${x}px,${y}px)` }} className="robber" pointerEvents="none">
      <g key={hopKey} className="robber-hop">
      <ellipse cy={14} rx={11} ry={3.5} fill="rgba(0,0,0,0.3)" />
      <path
        d="M-9 14 Q-10 8 -6 6 Q-9 2 -7 -4 Q-5 -8 -4 -9 A6.5 6.5 0 1 1 4 -9 Q5 -8 7 -4 Q9 2 6 6 Q10 8 9 14 Z"
        fill="#4a4540"
        stroke="#1d1a17"
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
      <path d="M-3 -16 Q-1 -18 1 -17" stroke="rgba(255,255,255,0.35)" strokeWidth={1.4} fill="none" strokeLinecap="round" />
      </g>
      <title>The robber</title>
    </g>
  );
}

function HarborBadge({ board, edge, kind }: { board: BoardData; edge: number; kind: BoardData["harbors"][number]["kind"] }) {
  const e = board.edges[edge];
  const a = board.vertices[e.a];
  const b = board.vertices[e.b];
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const tile = board.tiles[e.tiles[0]];
  const dx = mx - tile.x;
  const dy = my - tile.y;
  const len = Math.hypot(dx, dy);
  const hx = (mx + (dx / len) * 0.72) * S;
  const hy = (my + (dy / len) * 0.72) * S;
  const color = kind === "any" ? "#f7ecd2" : RESOURCE_COLOR[kind];
  return (
    <g className="harbor">
      {[a, b].map((v, i) => (
        <line key={i} x1={v.x * S} y1={v.y * S} x2={hx + (v.x * S - hx) * 0.35} y2={hy + (v.y * S - hy) * 0.35} stroke="#8a6238" strokeWidth={4.5} strokeLinecap="round" />
      ))}
      <circle cx={hx} cy={hy} r={23} fill={color} stroke="#8a6238" strokeWidth={2.5} />
      {kind !== "any" && (
        <g transform={`translate(${hx},${hy - 8}) scale(0.62)`}>
          <TerrainIcon terrain={kind} />
        </g>
      )}
      <text x={hx} y={hy + (kind === "any" ? 6 : 16)} textAnchor="middle" className="harbor-text" fill="#2b1d10">
        {kind === "any" ? "3:1" : "2:1"}
      </text>
      <title>{kind === "any" ? "Harbor: trade 3 of a kind for 1" : `Harbor: trade 2 ${RESOURCE_NAME[kind]} for 1`}</title>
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
        const c = { x: t.x, y: t.y };
        return { cx: c.x * S, cy: c.y * S, d: roundedHex(c.x * S, c.y * S, S * 0.97, 3) };
      }),
    [board]
  );
  // Coast and sea follow the island's shape: each tile drawn larger, unioned by overlap.
  const seaPath = useMemo(() => board.tiles.map((t) => roundedHex(t.x * S, t.y * S, S * 2.05, 40)).join(" "), [board]);
  const islandPath = useMemo(() => board.tiles.map((t) => roundedHex(t.x * S, t.y * S, S * 1.36, 14)).join(" "), [board]);
  const viewBox = useMemo(() => {
    const xs = board.vertices.map((v) => v.x * S);
    const ys = board.vertices.map((v) => v.y * S);
    const pad = S * 1.15;
    const x0 = Math.min(...xs) - pad;
    const y0 = Math.min(...ys) - pad;
    return `${x0.toFixed(0)} ${y0.toFixed(0)} ${(Math.max(...xs) + pad - x0).toFixed(0)} ${(Math.max(...ys) + pad - y0).toFixed(0)}`;
  }, [board]);

  const robberTile = board.tiles[state.robberTile];
  const robberC = { x: robberTile.x, y: robberTile.y };

  return (
    <svg className="board" viewBox={viewBox} role="img" aria-label="Hex Settlers board">
      <defs>
        {Object.entries(TERRAIN_GRADIENT).map(([k, [c1, c2]]) => (
          <linearGradient key={k} id={`terrain-${k}`} x1="0" y1="0" x2="0.2" y2="1">
            <stop offset="0%" stopColor={c1} />
            <stop offset="100%" stopColor={c2} />
          </linearGradient>
        ))}
        <pattern id="waves" width="34" height="18" patternUnits="userSpaceOnUse">
          <path d="M2 12 Q8.5 7 15 12 T28 12" fill="none" stroke="rgba(255,255,255,0.13)" strokeWidth={1.5} strokeLinecap="round" />
          <animateTransform attributeName="patternTransform" type="translate" from="0 0" to="34 0" dur="9s" repeatCount="indefinite" />
        </pattern>
        <filter id="islandShadow" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="4" stdDeviation="5" floodColor="#0d2f4a" floodOpacity="0.45" />
        </filter>
      </defs>

      <path d={seaPath} fill="#3a7fb4" className="sea" />
      <path d={seaPath} fill="url(#waves)" />
      <g filter="url(#islandShadow)">
        <path d={islandPath} fill="#c9ad6e" transform="translate(0,2)" />
        <path d={islandPath} fill="#e8d39b" />
      </g>

      {board.harbors.map((h) => (
        <HarborBadge key={h.edge} board={board} edge={h.edge} kind={h.kind} />
      ))}

      <g className="tiles">
        {board.tiles.map((t, i) => {
          const { cx, cy, d } = tilePaths[i];
          const isHit = hits.has(t.id);
          const clickable = ht.has(t.id);
          return (
            <g
              key={t.id}
              className={`tile ${clickable ? "tile-target" : ""} ${t.id === state.robberTile ? "tile-robbed" : ""}`}
              style={{ animationDelay: `${0.04 * ((t.q + 2) * 5 + (t.r + 2)) * 0.6}s` }}
              onClick={clickable ? () => onTile?.(t.id) : undefined}
            >
              <path d={d} fill={`url(#terrain-${t.terrain})`} stroke="#f3e6c4" strokeWidth={2.5} />
              {isHit && <path key={`hit-${hitKey}`} d={d} className="tile-hit" fill="none" stroke="#fff8dc" strokeWidth={4} />}
              {clickable && <path d={d} className="tile-ring" fill="rgba(255,255,255,0.12)" stroke="#fff" strokeWidth={3.5} />}
              <g transform={`translate(${cx},${cy - 29}) scale(1.15)`}>
                <TerrainIcon terrain={t.terrain} />
              </g>
              {t.number !== null && (
                <g transform={`translate(${cx},${cy + 8})`}>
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

      <Robber x={robberC.x * S} y={robberC.y * S + 6} hopKey={state.robberTile} />

      <g className="roads">
        {board.edges.map((e) => {
          const owner = state.roads[e.id];
          if (owner === null) return null;
          const a = board.vertices[e.a];
          const b = board.vertices[e.b];
          const x1 = (a.x + (b.x - a.x) * 0.2) * S;
          const y1 = (a.y + (b.y - a.y) * 0.2) * S;
          const x2 = (b.x + (a.x - b.x) * 0.2) * S;
          const y2 = (b.y + (a.y - b.y) * 0.2) * S;
          const color = PLAYER_COLORS[owner];
          return (
            <g key={e.id} className="road">
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#2a1c10" strokeWidth={9.5} strokeLinecap="square" />
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={6} strokeLinecap="square" />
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
          b ? <Piece key={`${v}-${b.kind}`} b={b} x={board.vertices[v].x * S} y={board.vertices[v].y * S} /> : null
        )}
      </g>

      <g className="sparks" pointerEvents="none">
        {sparks && hitTiles.flatMap((tid) => {
          const tile = board.tiles[tid];
          if (tile.terrain === "desert") return [];
          const c = { x: tile.x, y: tile.y };
          return tile.vertices.flatMap((v, vi) => {
            const b = state.buildings[v];
            if (!b) return [];
            const vert = board.vertices[v];
            const dx = (c.x - vert.x) * S;
            const dy = (c.y - vert.y) * S;
            return Array.from({ length: b.kind === "city" ? 2 : 1 }, (_, k) => (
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
