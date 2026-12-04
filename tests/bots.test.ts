import { describe, expect, it } from "vitest";
import { simulate } from "../src/bots/simulate";
import { botAction } from "../src/bots/bot";
import { mustApply, victoryPoints } from "../src/engine/game";
import { RESOURCES, emptyHand, type Action, type GameState } from "../src/engine/types";
import { afterSetup } from "./helpers";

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

  it("finish 5- and 6-player games on the large island", () => {
    for (let seed = 60; seed <= 65; seed++) {
      const r = simulate(seed, seed % 2 ? ["normal", "normal", "easy", "normal", "normal"] : ["normal", "normal", "normal", "normal", "easy", "normal"]);
      expect(r.errors).toEqual([]);
      expect(r.winner).not.toBeNull();
      expect(r.final.board.tiles).toHaveLength(30);
    }
  });

  it("keep the end-of-game stats consistent", () => {
    const r = simulate(3, ["normal", "normal", "normal", "normal"]);
    const st = r.final.stats;
    const rolls = st.rolls.reduce((a, b) => a + b, 0);
    expect(rolls).toBeGreaterThan(20);
    expect(st.rolls[0] + st.rolls[1]).toBe(0);
    expect(st.stolen.reduce((a, b) => a + b, 0)).toBe(st.lostToSteals.reduce((a, b) => a + b, 0));
    expect(st.produced.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });

  it("games end in a reasonable number of turns", () => {
    const turns: number[] = [];
    for (let seed = 40; seed < 50; seed++) turns.push(simulate(seed, ["normal", "normal", "normal"]).turns);
    const avg = turns.reduce((a, b) => a + b, 0) / turns.length;
    expect(avg).toBeLessThan(110);
  });
});

describe("bot trade answers", () => {
  // A main-phase position where player 0 offers seat 1 a 1-for-1 swap that seat 1 would normally take.
  function acceptedOffer() {
    const s = afterSetup(3, 42);
    s.phase = "main";
    s.current = 0;
    s.players[0].hand = { wood: 3, brick: 3, wool: 3, grain: 3, ore: 3 };
    const hands = [
      { wood: 0, brick: 0, wool: 3, grain: 2, ore: 2 },
      { wood: 3, brick: 0, wool: 3, grain: 3, ore: 0 },
      { wood: 0, brick: 3, wool: 3, grain: 0, ore: 3 },
      { wood: 1, brick: 1, wool: 4, grain: 1, ore: 0 }
    ];
    for (const hand of hands) {
      s.players[1].hand = { ...hand };
      for (const give of RESOURCES) {
        for (const get of RESOURCES) {
          if (give === get) continue;
          const offer = { type: "offerTrade" as const, player: 0, give: { ...emptyHand(), [give]: 1 }, get: { ...emptyHand(), [get]: 1 } };
          const a = botAction(mustApply(s, offer), 1, "normal");
          if (a?.type === "respondTrade" && a.accept) return { s, offer };
        }
      }
    }
    throw new Error("no acceptable offer found");
  }
  const answer = (s: GameState, offer: Action) => {
    const a = botAction(mustApply(s, offer), 1, "normal");
    return a?.type === "respondTrade" && a.accept;
  };

  it("stops answering yes to a player fishing with offer after offer", () => {
    const { s, offer } = acceptedOffer();
    s.offersThisTurn = 3; // the next offer is the fourth this turn
    expect(answer(s, offer)).toBe(false);
  });

  it("wants better than an even swap from someone ahead on points", () => {
    const { s, offer } = acceptedOffer();
    s.largestArmy = 0; // +2 visible VP for the proposer
    expect(answer(s, offer)).toBe(false);
  });

  it("can't see hidden VictoryPoints when judging who is ahead", () => {
    const { s, offer } = acceptedOffer();
    s.players[0].devCards = ["victoryPoint", "victoryPoint"];
    expect(answer(s, offer)).toBe(true);
  });
});
