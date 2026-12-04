import { Rng } from "./rng";
import type { Board, Edge, Harbor, HarborKind, Terrain, Tile, Vertex } from "./types";

const SQRT3 = Math.sqrt(3);

/** Axial coordinates of the 19 land tiles (radius 2), in a stable spiral-free order. */
export function landCoords(): { q: number; r: number }[] {
  const out: { q: number; r: number }[] = [];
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

const TERRAIN_BAG: Terrain[] = [
  ...Array<Terrain>(4).fill("wood"),
  ...Array<Terrain>(3).fill("brick"),
  ...Array<Terrain>(4).fill("wool"),
  ...Array<Terrain>(4).fill("grain"),
  ...Array<Terrain>(3).fill("ore"),
  "desert"
];

const NUMBER_BAG = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];

const HARBOR_BAG: HarborKind[] = ["any", "any", "any", "any", "wood", "brick", "wool", "grain", "ore"];

/** Coastal-edge indices (sorted by angle) that carry harbors: gaps of 3,4,3 keep harbors from sharing a corner. */
const HARBOR_SLOTS = [0, 3, 7, 10, 13, 17, 20, 23, 27];

/** Builds the vertex/edge graph for the fixed 19-tile island. Terrain and numbers are filled in by generateBoard. */
export function buildGeometry(): Board {
  const coords = landCoords();
  const vertices: Vertex[] = [];
  const keyToVertex = new Map<string, number>();
  const tiles: Tile[] = coords.map(({ q, r }, id) => {
    const c = tileCenter(q, r);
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
    return { id, q, r, terrain: "desert", number: null, vertices: vs };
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

export function generateBoard(rng: Rng): Board {
  const board = buildGeometry();
  const terrains = rng.shuffle([...TERRAIN_BAG]);
  board.tiles.forEach((t, i) => (t.terrain = terrains[i]));

  const land = board.tiles.filter((t) => t.terrain !== "desert");
  // Shuffle numbers until no two red numbers (6 and 8) touch.
  for (let attempt = 0; attempt < 500; attempt++) {
    const numbers = rng.shuffle([...NUMBER_BAG]);
    land.forEach((t, i) => (t.number = numbers[i]));
    const red = land.filter((t) => t.number === 6 || t.number === 8);
    const clash = red.some((a) => red.some((b) => a !== b && tilesAreAdjacent(a, b)));
    if (!clash) break;
  }

  const coast = coastalEdges(board);
  const kinds = rng.shuffle([...HARBOR_BAG]);
  const offset = rng.int(coast.length);
  const harbors: Harbor[] = HARBOR_SLOTS.map((slot, i) => ({ edge: coast[(slot + offset) % coast.length], kind: kinds[i] }));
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
