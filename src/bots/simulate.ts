import { apply, newGame, whoMustAct } from "../engine/game";
import type { GameState } from "../engine/types";
import { botAction, type BotLevel } from "./bot";

export interface SimResult {
  winner: number | null;
  turns: number;
  actions: number;
  errors: string[];
  final: GameState;
}

/** Plays an all-bot game to the end. */
export function simulate(seed: number, levels: BotLevel[], maxActions = 6000): SimResult {
  let s = newGame({ names: levels.map((_, i) => `Bot ${i + 1}`), seed });
  const errors: string[] = [];
  let actions = 0;
  while (s.phase !== "over" && actions < maxActions) {
    let acted = false;
    for (const p of whoMustAct(s)) {
      const a = botAction(s, p, levels[p]);
      if (!a) continue;
      const r = apply(s, a);
      actions++;
      if (!r.ok) {
        errors.push(`${a.type} by ${p}: ${r.error}`);
        // Recover so the sim keeps going.
        const fallback = s.phase === "main" && s.current === p ? apply(s, { type: "endTurn", player: p }) : null;
        if (fallback?.ok) s = fallback.state;
        else return { winner: null, turns: s.turn, actions, errors, final: s };
      } else {
        s = r.state;
      }
      acted = true;
      break;
    }
    if (!acted) {
      errors.push(`stuck in ${s.phase}`);
      break;
    }
  }
  return { winner: s.winner, turns: s.turn, actions, errors, final: s };
}
