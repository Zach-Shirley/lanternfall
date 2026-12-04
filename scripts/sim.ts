import { simulate } from "../src/bots/simulate";
import { victoryPoints } from "../src/engine/game";

const n = Number(process.argv[2] ?? 30);
const wins = [0, 0, 0, 0];
let turns = 0;
let errors = 0;
for (let seed = 1; seed <= n; seed++) {
  const r = simulate(seed, ["normal", "normal", "easy", "easy"]);
  if (r.winner !== null) wins[r.winner]++;
  turns += r.turns;
  errors += r.errors.length;
  if (r.errors.length) console.log(seed, r.errors.slice(0, 3));
  if (seed <= 3) console.log(`seed ${seed}: winner ${r.winner} in ${r.turns} turns, vp`, r.final.players.map((_, p) => victoryPoints(r.final, p)));
}
console.log({ wins, avgTurns: turns / n, errors, note: "seats 0-1 normal, 2-3 easy" });
