// Trade activity of all-bot games: offers, accepted offers, bank trades per game.
// npx tsx scripts/bench/trades.ts [games] [players]
import { botAction } from "../../src/bots/bot";
import { apply, newGame, whoMustAct } from "../../src/engine/game";
import type { GameState } from "../../src/engine/types";

const games = Number(process.argv[2] ?? 100);
const players = Number(process.argv[3] ?? 4);
let offers = 0, accepted = 0, bank = 0, turns = 0, errors = 0;
for (let g = 0; g < games; g++) {
  let s: GameState = newGame({ names: Array.from({ length: players }, (_, i) => `B${i}`), seed: 5000 + g });
  let n = 0;
  while (s.phase !== "over" && n < 20000) {
    const p = whoMustAct(s).find((q) => botAction(s, q, "normal"));
    if (p === undefined) break;
    const a = botAction(s, p, "normal")!;
    if (a.type === "offerTrade") offers++;
    if (a.type === "acceptOffer") accepted++;
    if (a.type === "bankTrade") bank++;
    const r = apply(s, a);
    n++;
    if (!r.ok) { errors++; const fb = apply(s, { type: "endTurn", player: s.current }); if (!fb.ok) break; s = fb.state; } else s = r.state;
  }
  turns += s.turn;
}
console.log(`${players}p x ${games}: per game offers ${(offers / games).toFixed(1)}, accepted ${(accepted / games).toFixed(1)}, bank ${(bank / games).toFixed(1)}, turns ${(turns / games).toFixed(0)}, errors ${errors}`);
