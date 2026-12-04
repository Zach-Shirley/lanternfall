import { describe, expect, it } from "vitest";
import { simulate } from "../src/bots/simulate";
import { victoryPoints } from "../src/engine/game";

describe("bots", () => {
  it("finish 4-player games with no illegal moves", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const r = simulate(seed, ["normal", "normal", "normal", "normal"]);
      expect(r.errors).toEqual([]);
      expect(r.winner).not.toBeNull();
      expect(victoryPoints(r.final, r.winner!)).toBeGreaterThanOrEqual(10);
    }
  });

  it("finish 2- and 3-player games, including easy bots", () => {
    for (let seed = 20; seed <= 27; seed++) {
      const r = simulate(seed, seed % 2 ? ["easy", "normal"] : ["normal", "easy", "normal"]);
      expect(r.errors).toEqual([]);
      expect(r.winner).not.toBeNull();
    }
  });

  it("games end in a reasonable number of turns", () => {
    const turns: number[] = [];
    for (let seed = 40; seed < 50; seed++) turns.push(simulate(seed, ["normal", "normal", "normal"]).turns);
    const avg = turns.reduce((a, b) => a + b, 0) / turns.length;
    expect(avg).toBeLessThan(110);
  });
});
