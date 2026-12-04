// Strength benchmark: the current Normal bot vs a frozen baseline copy, seats rotated.
// npx tsx scripts/bench/bench.ts [games] [players]
import { botAction } from "../../src/bots/bot";
import { apply, newGame, whoMustAct } from "../../src/engine/game";
import type { Action, GameState } from "../../src/engine/types";
import { botAction as baselineAction } from "./baseline-bot";

const games = Number(process.argv[2] ?? 200);
const players = Number(process.argv[3] ?? 4);
let newWins = 0;
let baseWins = 0;
let errors = 0;
let turns = 0;
for (let g = 0; g < games; g++) {
  // Mirrored pairs: the same seed twice with the seat assignment swapped, cycling patterns.
  const pair = Math.floor(g / 2);
  const patterns = players === 2 ? [[1, 0]] : players === 3 ? [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [0, 1, 1], [1, 0, 1]] : [[1, 0, 1, 0], [1, 1, 0, 0], [1, 0, 0, 1]];
  const base = patterns[pair % patterns.length].map(Boolean);
  const isNew = g % 2 === 0 ? base : base.map((x) => !x);
  let s: GameState = newGame({ names: isNew.map((n, i) => (n ? `New${i}` : `Base${i}`)), seed: 1000 + pair });
  let n = 0;
  while (s.phase !== "over" && n < 8000) {
    let acted = false;
    for (const p of whoMustAct(s)) {
      const a: Action | null = isNew[p] ? botAction(s, p, "normal") : baselineAction(s, p, "normal");
      if (!a) continue;
      const r = apply(s, a);
      n++;
      if (r.ok) s = r.state;
      else {
        errors++;
        const fb = apply(s, { type: "endTurn", player: s.current });
        if (!fb.ok) n = 99999;
        else s = fb.state;
      }
      acted = true;
      break;
    }
    if (!acted) break;
  }
  turns += s.turn;
  if (s.winner !== null) (isNew[s.winner] ? newWins++ : baseWins++);
}
const decided = newWins + baseWins;
// In 3p games the new bot holds half the seats on average across the mirrored pairs.
console.log(`${players}p x ${games}: new ${newWins} (${((100 * newWins) / decided).toFixed(1)}%), baseline ${baseWins}, errors ${errors}, avg turns ${(turns / games).toFixed(1)}`);
