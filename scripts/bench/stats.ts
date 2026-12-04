import { simulate } from "../../src/bots/simulate";
import { hiddenVictoryPoints } from "../../src/engine/game";
const n = Number(process.argv[2] ?? 60);
const acc = { settlements: 0, cities: 0, road: 0, watch: 0, lamp: 0, turns: 0, devCardsBought: 0, bankTrades: 0, offers: 0, deals: 0 };
for (let g = 0; g < n; g++) {
  const r = simulate(500 + g, ["normal", "normal", "normal", "normal"]);
  const s = r.final;
  const w = s.winner!;
  s.buildings.forEach((b) => {
    if (b?.owner === w) b.kind === "city" ? acc.cities++ : acc.settlements++;
  });
  if (s.longestRoad === w) acc.road++;
  if (s.largestArmy === w) acc.watch++;
  acc.lamp += hiddenVictoryPoints(s, w);
  acc.turns += s.turn;
}
for (const k of Object.keys(acc) as (keyof typeof acc)[]) acc[k] = +(acc[k] / n).toFixed(2);
console.log("winner averages", acc);
