import { describe, expect, it } from "vitest";
import { pips, tilesAreAdjacent } from "../src/engine/board";
import { botAction } from "../src/bots/bot";
import { apply, legalRoadSpots, legalSettlementSpots, mustApply, newGame, robberTiles, victoryPoints, whoMustAct } from "../src/engine/game";
import { DEFAULT_OPTIONS, normalizeOptions, type GameOptions, type GameState } from "../src/engine/types";
import { viewFor } from "../src/engine/view";

function setupDone(options: Partial<GameOptions>, players = 4, seed = 9): GameState {
  let s = newGame({ names: ["A", "B", "C", "D", "E", "F"].slice(0, players), seed, options });
  while (s.phase === "setup") {
    const p = s.setup.order[s.setup.pos];
    if (s.setup.step === "settlement") s = mustApply(s, { type: "build", player: p, kind: "settlement", at: legalSettlementSpots(s, p)[0] });
    else s = mustApply(s, { type: "build", player: p, kind: "road", at: legalRoadSpots(s, p)[0] });
  }
  return s;
}

function botGame(options: Partial<GameOptions>, players: number, seed: number): GameState {
  let s = setupDone(options, players, seed);
  for (let n = 0; n < 30000 && s.phase !== "over"; n++) {
    const p = whoMustAct(s).find((q) => botAction(s, q, "normal"));
    if (p === undefined) break;
    s = mustApply(s, botAction(s, p, "normal")!);
  }
  return s;
}

describe("table options", () => {
  it("clamps options to legal values", () => {
    expect(normalizeOptions(undefined)).toEqual(DEFAULT_OPTIONS);
    expect(normalizeOptions({ vpToWin: 7 }).vpToWin).toBe(10);
    expect(normalizeOptions({ vpToWin: 16 }).vpToWin).toBe(10);
    expect(normalizeOptions({ vpToWin: 12.5 }).vpToWin).toBe(10);
    expect(normalizeOptions({ vpToWin: 15, friendlyRobber: true, balancedDice: true })).toEqual({ vpToWin: 15, friendlyRobber: true, balancedDice: true });
    expect(normalizeOptions({ friendlyRobber: "yes" as unknown as boolean }).friendlyRobber).toBe(false);
  });

  it("the game ends at the chosen points target", () => {
    for (const vp of [8, 12]) {
      const s = botGame({ vpToWin: vp }, 4, 30 + vp);
      expect(s.phase).toBe("over");
      expect(victoryPoints(s, s.winner!)).toBeGreaterThanOrEqual(vp);
      for (let p = 0; p < 4; p++) if (p !== s.winner) expect(victoryPoints(s, p)).toBeLessThan(vp);
    }
  });

  it("friendly robber keeps away from players with 2 or fewer points", () => {
    let s = setupDone({ friendlyRobber: true });
    // Everyone has 2 points after setup: every tile with a building of another player is off limits for player 0.
    const allowed = robberTiles(s, 0);
    for (const t of allowed) {
      for (const v of s.board.tiles[t].vertices) {
        const b = s.buildings[v];
        if (b) expect(b.owner).toBe(0);
      }
    }
    const blocked = s.board.tiles.find((t) => t.id !== s.robberTile && !allowed.includes(t.id))!;
    s.current = 0;
    s.phase = "robber";
    s.robberReturn = "main";
    expect(apply(s, { type: "moveRobber", player: 0, tile: blocked.id, victim: null }).ok).toBe(false);
    // Without the option, every other tile is allowed.
    const plain = setupDone({});
    expect(robberTiles(plain, 0)).toHaveLength(plain.board.tiles.length - 1);
    // Bots respect it across whole games.
    const g = botGame({ friendlyRobber: true }, 4, 5);
    expect(g.phase).toBe("over");
  });

  it("balanced dice deal each of the 36 combinations at most once before reshuffling", () => {
    let s = setupDone({ balancedDice: true });
    const seen = new Set<number>();
    for (let i = 0; i < 32; i++) {
      s.current = 0;
      s.phase = "roll";
      s.trade = null;
      s = mustApply(s, { type: "roll", player: 0 });
      const code = s.dice![0] * 10 + s.dice![1];
      expect(seen.has(code)).toBe(false);
      seen.add(code);
    }
    expect(s.diceDeck).toHaveLength(4);
    // Online views never reveal the order of the rest.
    expect(viewFor(s, 0).diceDeck).toEqual([0, 0, 0, 0]);
    const g = botGame({ balancedDice: true }, 4, 6);
    expect(g.phase).toBe("over");
  });
});

describe("balanced map", () => {
  it("keeps same terrain apart and corners at 12 pips or fewer", () => {
    for (const players of [4, 6]) {
      for (let seed = 1; seed <= 20; seed++) {
        const t0 = Date.now();
        const { board } = newGame({ names: ["A", "B", "C", "D", "E", "F"].slice(0, players), seed, options: { balancedMap: true } });
        expect(Date.now() - t0).toBeLessThan(200);
        for (const a of board.tiles) {
          for (const b of board.tiles) {
            if (a.id < b.id && a.terrain !== "desert" && a.terrain === b.terrain) expect(tilesAreAdjacent(a, b)).toBe(false);
          }
        }
        for (const v of board.vertices) {
          expect(v.tiles.reduce((n, id) => n + pips(board.tiles[id].number), 0)).toBeLessThanOrEqual(12);
        }
      }
    }
  });
});
