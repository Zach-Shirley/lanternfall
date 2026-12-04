import { legalSettlementSpots, legalRoadSpots, mustApply, newGame } from "../src/engine/game";
import type { GameState } from "../src/engine/types";

export function fresh(players = 3, seed = 42): GameState {
  return newGame({ names: ["Ash", "Brin", "Cole", "Dara"].slice(0, players), seed });
}

/** Runs setup by always taking the first legal spot. */
export function afterSetup(players = 3, seed = 42): GameState {
  let s = fresh(players, seed);
  while (s.phase === "setup") {
    const p = s.setup.order[s.setup.pos];
    if (s.setup.step === "settlement") s = mustApply(s, { type: "build", player: p, kind: "settlement", at: legalSettlementSpots(s, p)[0] });
    else s = mustApply(s, { type: "build", player: p, kind: "road", at: legalRoadSpots(s, p)[0] });
  }
  return s;
}

/** An empty board in the main phase, for placing pieces by hand. */
export function blankMain(players = 3, seed = 42): GameState {
  const s = fresh(players, seed);
  s.phase = "main";
  s.turn = 1;
  s.setup.pos = s.setup.order.length;
  return s;
}

/** Find a path of n edges starting at vertex v (simple, no revisits). */
export function edgePath(s: GameState, start: number, n: number): { edges: number[]; vertices: number[] } {
  const go = (v: number, seen: Set<number>, edges: number[], verts: number[]): { edges: number[]; vertices: number[] } | null => {
    if (edges.length === n) return { edges, vertices: verts };
    for (const e of s.board.vertices[v].edges) {
      const edge = s.board.edges[e];
      const o = edge.a === v ? edge.b : edge.a;
      if (seen.has(o)) continue;
      seen.add(o);
      const r = go(o, seen, [...edges, e], [...verts, o]);
      if (r) return r;
      seen.delete(o);
    }
    return null;
  };
  const r = go(start, new Set([start]), [], [start]);
  if (!r) throw new Error("no path");
  return r;
}
