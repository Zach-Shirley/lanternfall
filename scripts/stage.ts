// Shared by the README capture scripts: a simulated mid-game position with the seat names in place of "Bot N".
import { simulate } from "../src/bots/simulate";
import { legalSettlementSpots } from "../src/engine/game";
import type { GameState } from "../src/engine/types";

export const seats = [
  { name: "Player 1", kind: "human" },
  { name: "Corvin", kind: "bot", level: "normal" },
  { name: "Isolde", kind: "bot", level: "normal" },
  { name: "Thane", kind: "bot", level: "normal" }
];

export function stage(cuts: number[]): GameState {
  let state = simulate(5, ["normal", "normal", "normal", "normal"], cuts[0]).final;
  for (const cut of cuts) {
    state = simulate(5, ["normal", "normal", "normal", "normal"], cut).final;
    if (state.phase !== "over" && legalSettlementSpots(state, 0).length) break;
  }
  // Hand the turn to the human, about to roll.
  Object.assign(state, { phase: "roll", current: 0, trade: null, devPlayedThisTurn: false, pendingDiscard: [0, 0, 0, 0] });
  state.players.forEach((pl, i) => (pl.name = seats[i].name));
  const rename = (t: string) => t.replace(/Bot ([1-4])/g, (_, n) => seats[Number(n) - 1].name);
  state.log = state.log.map((e) => ({ ...e, text: rename(e.text) }));
  return state;
}
