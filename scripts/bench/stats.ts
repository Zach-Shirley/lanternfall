import { simulate } from "../../src/bots/simulate";
import { hiddenVictoryPoints } from "../../src/engine/game";
const n = Number(process.argv[2] ?? 60);
const acc = { lanterns: 0, beacons: 0, road: 0, watch: 0, lamp: 0, turns: 0, omensBought: 0, bankTrades: 0, offers: 0, deals: 0 };
for (let g = 0; g < n; g++) {
  const r = simulate(500 + g, ["normal", "normal", "normal", "normal"]);
  const s = r.final;
  const w = s.winner!;
  s.buildings.forEach((b) => {
    if (b?.owner === w) b.kind === "beacon" ? acc.beacons++ : acc.lanterns++;
  });
  if (s.longestRoad === w) acc.road++;
  if (s.nightWatch === w) acc.watch++;
  acc.lamp += hiddenVictoryPoints(s, w);
  acc.turns += s.turn;
}
for (const k of Object.keys(acc) as (keyof typeof acc)[]) acc[k] = +(acc[k] / n).toFixed(2);
console.log("winner averages", acc);
