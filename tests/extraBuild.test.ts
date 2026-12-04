import { describe, expect, it } from "vitest";
import { botAction } from "../src/bots/bot";
import { apply, legalRoadSpots, legalSettlementSpots, mustApply, newGame, victoryPoints, whoMustAct } from "../src/engine/game";
import { COSTS, emptyHand, type GameState } from "../src/engine/types";

function setupDone(players: number, seed = 7): GameState {
  let s = newGame({ names: ["A", "B", "C", "D", "E", "F"].slice(0, players), seed });
  while (s.phase === "setup") {
    const p = s.setup.order[s.setup.pos];
    if (s.setup.step === "settlement") s = mustApply(s, { type: "build", player: p, kind: "settlement", at: legalSettlementSpots(s, p)[0] });
    else s = mustApply(s, { type: "build", player: p, kind: "road", at: legalRoadSpots(s, p)[0] });
  }
  return s;
}

/** Main phase of player 0's turn, every hand empty except as given. */
function mainOf0(players: number): GameState {
  const s = setupDone(players);
  s.current = 0;
  s.phase = "main";
  s.dice = [3, 4];
  for (const pl of s.players) pl.hand = emptyHand();
  return s;
}

describe("extra building phase (5-6 players)", () => {
  it("after a turn, players who can build get a chance in order; the rest are skipped", () => {
    let s = mainOf0(5);
    s.players[2].hand = { ...COSTS.dev };
    s.players[4].hand = { ...COSTS.road };
    const turn = s.turn;
    s = mustApply(s, { type: "endTurn", player: 0 });
    expect(s.phase).toBe("extraBuild");
    expect(s.current).toBe(2);
    expect(s.turn).toBe(turn);
    // Only building and buying: no rolling, trading or offers.
    expect(apply(s, { type: "roll", player: 2 }).ok).toBe(false);
    expect(apply(s, { type: "bankTrade", player: 2, give: "ore", get: "wood" }).ok).toBe(false);
    expect(apply(s, { type: "offerTrade", player: 2, give: { ...emptyHand(), ore: 1 }, get: { ...emptyHand(), wood: 1 } }).ok).toBe(false);
    s = mustApply(s, { type: "buyDev", player: 2 });
    expect(s.players[2].newDevCards.length).toBe(1);
    s = mustApply(s, { type: "endTurn", player: 2 });
    // The card is playable from that player's next turn.
    expect(s.players[2].newDevCards.length).toBe(0);
    expect(s.players[2].devCards.length).toBe(1);
    expect(s.current).toBe(4);
    s = mustApply(s, { type: "build", player: 4, kind: "road", at: legalRoadSpots(s, 4)[0] });
    s = mustApply(s, { type: "endTurn", player: 4 });
    expect(s.phase).toBe("roll");
    expect(s.current).toBe(1);
    expect(s.turn).toBe(turn + 1);
  });

  it("goes straight to the next turn when nobody can build, and never happens with 4 players", () => {
    let s = mainOf0(6);
    s = mustApply(s, { type: "endTurn", player: 0 });
    expect(s.phase).toBe("roll");
    expect(s.current).toBe(1);
    let f = mainOf0(4);
    f.players[2].hand = { ...COSTS.city };
    f = mustApply(f, { type: "endTurn", player: 0 });
    expect(f.phase).toBe("roll");
    expect(f.current).toBe(1);
  });

  it("points from extra building only win once that player's own turn starts", () => {
    let s = mainOf0(5);
    s.players[1].hand = { ...COSTS.dev };
    s.deck.push("victoryPoint");
    // Give player 1 nine points' worth of hidden cards so the bought card makes ten.
    s.players[1].devCards.push(...Array(7).fill("victoryPoint"));
    expect(victoryPoints(s, 1)).toBe(9);
    s = mustApply(s, { type: "endTurn", player: 0 });
    s = mustApply(s, { type: "buyDev", player: 1 });
    expect(victoryPoints(s, 1)).toBe(10);
    expect(s.phase).toBe("extraBuild");
    expect(s.winner).toBeNull();
    s = mustApply(s, { type: "endTurn", player: 1 });
    expect(s.current).toBe(1);
    expect(s.winner).toBe(1);
  });

  it("bot-only 5 and 6 player games use the phase and finish", () => {
    for (const players of [5, 6]) {
      let s = setupDone(players, 11 + players);
      let extra = 0;
      for (let n = 0; n < 20000 && s.phase !== "over"; n++) {
        const p = whoMustAct(s).find((q) => botAction(s, q, "normal"));
        if (p === undefined) break;
        if (s.phase === "extraBuild") extra++;
        s = mustApply(s, botAction(s, p, "normal")!);
      }
      expect(s.phase).toBe("over");
      expect(extra).toBeGreaterThan(0);
    }
  });
});
