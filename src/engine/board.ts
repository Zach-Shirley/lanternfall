import { Rng } from "./rng";
import type { Board, Edge, Harbor, HarborKind, Terrain, Tile, Vertex } from "./types";

const SQRT3 = Math.sqrt(3);

export type BoardSize = "standard" | "large";

/** Axial coordinates of the land tiles: 19 (radius 2) for 2-4 players, 30 (rows 3-4-5-6-5-4-3) for 5-6. */
export function landCoords(size: BoardSize = "standard"): { q: number; r: number }[] {
  const out: { q: number; r: number }[] = [];
  if (size === "large") {
    // Each row down the top half starts half a hex further left; the bottom half ends half a hex further left.
    for (let r = -3; r <= 3; r++) {
      const qs = r <= 0 ? -r - 3 : -3;
      const qe = r <= 0 ? 2 : 2 - r;
      for (let q = qs; q <= qe; q++) out.push({ q, r });
    }
    return out;
  }
  for (let r = -2; r <= 2; r++) {
    for (let q = -2; q <= 2; q++) {
      if (Math.abs(q + r) <= 2) out.push({ q, r });
    }
  }
  return out;
}

/** Pointy-top hex centre for unit size. */
export function tileCenter(q: number, r: number): { x: number; y: number } {
  return { x: SQRT3 * (q + r / 2), y: 1.5 * r };
}

export function cornerOffset(i: number): { x: number; y: number } {
  const angle = (Math.PI / 180) * (60 * i - 30);
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

const fill = <T,>(n: number, v: T): T[] => Array<T>(n).fill(v);

const BAGS = {
  standard: {
    terrain: [...fill<Terrain>(4, "wood"), ...fill<Terrain>(3, "brick"), ...fill<Terrain>(4, "wool"), ...fill<Terrain>(4, "grain"), ...fill<Terrain>(3, "ore"), "desert"] as Terrain[],
    numbers: [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
    harbors: ["any", "any", "any", "any", "wood", "brick", "wool", "grain", "ore"] as HarborKind[]
  },
  large: {
    terrain: [...fill<Terrain>(6, "wood"), ...fill<Terrain>(5, "brick"), ...fill<Terrain>(6, "wool"), ...fill<Terrain>(6, "grain"), ...fill<Terrain>(5, "ore"), ...fill<Terrain>(2, "desert")],
    numbers: [2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12],
    harbors: ["any", "any", "any", "any", "any", "wood", "brick", "wool", "wool", "grain", "ore"] as HarborKind[]
  }
};

/** Coastal-edge indices (sorted by angle) that carry harbors on the standard island: gaps of 3,4,3 keep harbors from sharing a corner. */
const HARBOR_SLOTS = [0, 3, 7, 10, 13, 17, 20, 23, 27];

/** Builds the vertex/edge graph for the island. Terrain and numbers are filled in by generateBoard. */
export function buildGeometry(size: BoardSize = "standard"): Board {
  const coords = landCoords(size);
  // Centre the island on the origin (the large layout's axial grid sits half a hex off).
  const centres = coords.map(({ q, r }) => tileCenter(q, r));
  const ox = centres.reduce((n, c) => n + c.x, 0) / centres.length;
  const oy = centres.reduce((n, c) => n + c.y, 0) / centres.length;
  const vertices: Vertex[] = [];
  const keyToVertex = new Map<string, number>();
  const tiles: Tile[] = coords.map(({ q, r }, id) => {
    const raw = tileCenter(q, r);
    const c = { x: raw.x - ox, y: raw.y - oy };
    const vs: number[] = [];
    for (let i = 0; i < 6; i++) {
      const o = cornerOffset(i);
      const x = c.x + o.x;
      const y = c.y + o.y;
      const key = `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
      let v = keyToVertex.get(key);
      if (v === undefined) {
        v = vertices.length;
        keyToVertex.set(key, v);
        vertices.push({ id: v, x, y, tiles: [], edges: [], neighbors: [], harbor: null });
      }
      vertices[v].tiles.push(id);
      vs.push(v);
    }
    return { id, q, r, x: c.x, y: c.y, terrain: "desert", number: null, vertices: vs };
  });

  const edges: Edge[] = [];
  const keyToEdge = new Map<string, number>();
  for (const tile of tiles) {
    for (let i = 0; i < 6; i++) {
      const a = tile.vertices[i];
      const b = tile.vertices[(i + 1) % 6];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      let e = keyToEdge.get(key);
      if (e === undefined) {
        e = edges.length;
        keyToEdge.set(key, e);
        edges.push({ id: e, a: Math.min(a, b), b: Math.max(a, b), tiles: [] });
        vertices[a].edges.push(e);
        vertices[b].edges.push(e);
        vertices[a].neighbors.push(b);
        vertices[b].neighbors.push(a);
      }
      edges[e].tiles.push(tile.id);
    }
  }
  return { tiles, vertices, edges, harbors: [] };
}

export function tilesAreAdjacent(a: Tile, b: Tile): boolean {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)) === 1;
}

/** Coastal edges sorted clockwise by angle around the centre. */
export function coastalEdges(board: Board): number[] {
  return board.edges
    .filter((e) => e.tiles.length === 1)
    .map((e) => {
      const a = board.vertices[e.a];
      const b = board.vertices[e.b];
      return { id: e.id, angle: Math.atan2((a.y + b.y) / 2, (a.x + b.x) / 2) };
    })
    .sort((m, n) => m.angle - n.angle)
    .map((m) => m.id);
}

/** Harbor edges spread evenly round the coast, never two on one corner. */
function harborEdges(board: Board, count: number, rng: Rng, size: BoardSize): number[] {
  const coast = coastalEdges(board);
  if (size === "standard") {
    const offset = rng.int(coast.length);
    return HARBOR_SLOTS.map((slot) => coast[(slot + offset) % coast.length]);
  }
  const shares = (x: number, y: number) => {
    const a = board.edges[x];
    const b = board.edges[y];
    return a.a === b.a || a.a === b.b || a.b === b.a || a.b === b.b;
  };
  for (let attempt = 0; attempt < 200; attempt++) {
    const offset = rng.int(coast.length);
    const step = coast.length / count;
    const picks = Array.from({ length: count }, (_, i) => coast[(Math.round(i * step) + offset) % coast.length]);
    if (picks.every((x, i) => picks.every((y, j) => i === j || !shares(x, y)))) return picks;
  }
  throw new Error("could not place harbors");
}

/** Swap random pairs of tiles, keeping every swap that doesn't add problems, until none are left (bounded). */
function settle(rng: Rng, tiles: Tile[], problems: () => number, swap: (a: Tile, b: Tile) => void) {
  let now = problems();
  for (let i = 0; now > 0 && i < 5000; i++) {
    const a = tiles[rng.int(tiles.length)];
    const b = tiles[rng.int(tiles.length)];
    swap(a, b);
    const next = problems();
    if (next <= now) now = next;
    else swap(a, b);
  }
}

export function generateBoard(rng: Rng, size: BoardSize = "standard", balanced = false): Board {
  const board = buildGeometry(size);
  const bags = BAGS[size];
  const terrains = rng.shuffle([...bags.terrain]);
  board.tiles.forEach((t, i) => (t.terrain = terrains[i]));
  const touching = board.tiles.flatMap((x) => board.tiles.filter((y) => x.id < y.id && tilesAreAdjacent(x, y)).map((y) => [x, y] as const));
  if (balanced) {
    const clashes = () => touching.filter(([x, y]) => x.terrain !== "desert" && x.terrain === y.terrain).length;
    const swap = (x: Tile, y: Tile) => ([x.terrain, y.terrain] = [y.terrain, x.terrain]);
    settle(rng, board.tiles, clashes, swap);
  }

  const land = board.tiles.filter((t) => t.terrain !== "desert");
  const isRed = (t: Tile) => t.number === 6 || t.number === 8;
  // Shuffle numbers until no two red numbers (6 and 8) touch.
  for (let attempt = 0; attempt < 3000; attempt++) {
    const numbers = rng.shuffle([...bags.numbers]);
    land.forEach((t, i) => (t.number = numbers[i]));
    if (!touching.some(([x, y]) => isRed(x) && isRed(y))) break;
  }
  if (balanced) {
    // Then swap numbers until no corner is worth more than 12 pips, still keeping the red numbers apart.
    const excess = () =>
      touching.filter(([x, y]) => isRed(x) && isRed(y)).length * 10 +
      board.vertices.reduce((n, v) => n + Math.max(0, v.tiles.reduce((m, id) => m + pips(board.tiles[id].number), 0) - 12), 0);
    const swap = (x: Tile, y: Tile) => ([x.number, y.number] = [y.number, x.number]);
    settle(rng, land, excess, swap);
  }

  const kinds = rng.shuffle([...bags.harbors]);
  const harbors: Harbor[] = harborEdges(board, kinds.length, rng, size).map((edge, i) => ({ edge, kind: kinds[i] }));
  for (const h of harbors) {
    const e = board.edges[h.edge];
    board.vertices[e.a].harbor = h.kind;
    board.vertices[e.b].harbor = h.kind;
  }
  board.harbors = harbors;
  return board;
}

/** Number of ways to roll n with 2d6 (the "pips" on a number token). */
export function pips(n: number | null): number {
  if (n === null) return 0;
  return 6 - Math.abs(7 - n);
}
