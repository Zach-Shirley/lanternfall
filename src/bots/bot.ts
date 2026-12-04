import { pips } from "../engine/board";
import {
  canAfford,
  legalBeaconSpots,
  legalLanternSpots,
  legalRoadSpots,
  publicVictoryPoints,
  roadIsLegal,
  stealTargets,
  tradeRatio,
  victoryPoints
} from "../engine/game";
import { COSTS, RESOURCES, emptyHand, handSize, type Action, type GameState, type Hand, type Resource } from "../engine/types";

export type BotLevel = "easy" | "normal";

type Goal = "beacon" | "lantern" | "road" | "omen";

const BASE_WEIGHT: Record<Resource, number> = { wood: 1, stone: 1, silk: 0.85, grain: 1.05, silver: 1.05 };

/* ------------------------------------------------------------- evaluation */

/** Expected yield per resource for a player (pips summed over their lights). */
export function production(s: GameState, p: number): Hand {
  const out = emptyHand();
  s.buildings.forEach((b, v) => {
    if (!b || b.owner !== p) return;
    for (const t of s.board.vertices[v].tiles) {
      const tile = s.board.tiles[t];
      if (tile.terrain === "ash" || t === s.fogTile) continue;
      out[tile.terrain] += pips(tile.number) * (b.kind === "beacon" ? 2 : 1);
    }
  });
  return out;
}

/** How good a corner is for player p to settle. */
export function vertexValue(s: GameState, p: number, v: number): number {
  const vert = s.board.vertices[v];
  const have = production(s, p);
  let score = 0;
  const seen = new Set<Resource>();
  for (const t of vert.tiles) {
    const tile = s.board.tiles[t];
    if (tile.terrain === "ash") continue;
    const pip = pips(tile.number);
    let w = BASE_WEIGHT[tile.terrain];
    if (have[tile.terrain] === 0) w += 0.45; // a resource we don't make yet
    if (seen.has(tile.terrain)) w -= 0.15;
    seen.add(tile.terrain);
    score += pip * w;
  }
  if (vert.harbor) {
    if (vert.harbor === "any") score += 1.2;
    else score += have[vert.harbor] >= 4 ? 2.5 : 0.6;
  }
  return score;
}

function goalCost(goal: Goal): Hand {
  return COSTS[goal === "road" ? "road" : goal];
}

function missing(hand: Hand, cost: Hand): Hand {
  const out = emptyHand();
  for (const r of RESOURCES) out[r] = Math.max(0, cost[r] - hand[r]);
  return out;
}

/** Shortest-path planner: the first Causeway towards the best open corner. */
export function roadPlan(s: GameState, p: number): { edge: number; target: number; score: number } | null {
  const { vertices, edges } = s.board;
  const dist = new Map<number, number>();
  const firstEdge = new Map<number, number>();
  const queue: number[] = [];
  vertices.forEach((v) => {
    const b = s.buildings[v.id];
    const ownLight = b && b.owner === p;
    const ownRoad = v.edges.some((e) => s.roads[e] === p);
    if (ownLight || (ownRoad && !(b && b.owner !== p))) {
      dist.set(v.id, 0);
      queue.push(v.id);
    }
  });
  while (queue.length) {
    const v = queue.shift()!;
    const d = dist.get(v)!;
    if (d >= 4) continue;
    const b = s.buildings[v];
    if (d > 0 && b) continue; // can't pass through a light
    for (const e of vertices[v].edges) {
      if (s.roads[e] !== null) continue;
      const edge = edges[e];
      const o = edge.a === v ? edge.b : edge.a;
      if (dist.has(o)) continue;
      dist.set(o, d + 1);
      firstEdge.set(o, d === 0 ? e : firstEdge.get(v)!);
      queue.push(o);
    }
  }
  let best: { edge: number; target: number; score: number } | null = null;
  for (const [v, d] of dist) {
    if (d === 0) continue;
    if (s.buildings[v] || vertices[v].neighbors.some((n) => s.buildings[n])) continue;
    const score = vertexValue(s, p, v) / (0.6 + d);
    const edge = firstEdge.get(v)!;
    if (!roadIsLegal(s, edge, p)) continue;
    if (!best || score > best.score) best = { edge, target: v, score };
  }
  return best;
}

function bestLanternSpot(s: GameState, p: number, level: BotLevel): number | null {
  const spots = legalLanternSpots(s, p);
  if (!spots.length) return null;
  const ranked = spots.map((v) => ({ v, score: vertexValue(s, p, v) })).sort((a, b) => b.score - a.score);
  if (level === "easy") return ranked[Math.floor(Math.random() * Math.min(3, ranked.length))].v;
  return ranked[0].v;
}

function bestBeaconSpot(s: GameState, p: number): number | null {
  const spots = legalBeaconSpots(s, p);
  if (!spots.length) return null;
  const val = (v: number) =>
    s.board.vertices[v].tiles.reduce((sum, t) => sum + (t === s.fogTile ? 0 : pips(s.board.tiles[t].number)), 0);
  return spots.sort((a, b) => val(b) - val(a))[0];
}

function chooseGoal(s: GameState, p: number): Goal {
  const pl = s.players[p];
  const options: { goal: Goal; value: number }[] = [];
  if (pl.beaconsLeft > 0 && legalBeaconSpots(s, p).length) options.push({ goal: "beacon", value: 2.3 });
  const canLantern = pl.lanternsLeft > 0 && legalLanternSpots(s, p).length > 0;
  if (canLantern) options.push({ goal: "lantern", value: 2.4 });
  if (!canLantern && pl.roadsLeft > 0 && pl.lanternsLeft > 0 && roadPlan(s, p)) options.push({ goal: "road", value: 1.3 });
  // Late in the game an Omen (a 1-in-5 Lamplighter, or a Warden toward the Night Watch) is worth more.
  if (s.deck.length) options.push({ goal: "omen", value: victoryPoints(s, p) >= 8 ? 1.6 : 0.9 });
  if (!options.length) return "omen";
  // Expected rolls until affordable: each missing card arrives at its production rate, or by trading.
  const rate = production(s, p);
  let best = options[0];
  let bestScore = -1;
  for (const o of options) {
    const miss = missing(pl.hand, goalCost(o.goal));
    let eta = 0;
    for (const r of RESOURCES) if (miss[r] > 0) eta += miss[r] / ((s.playerCount * rate[r]) / 36 + 0.25);
    const score = o.value / (1 + eta);
    if (score > bestScore) {
      best = o;
      bestScore = score;
    }
  }
  return best.goal;
}

/** Cards the bot can spare while still working toward its goal. */
function surplus(hand: Hand, goal: Goal): Hand {
  const cost = goalCost(goal);
  const out = emptyHand();
  for (const r of RESOURCES) out[r] = Math.max(0, hand[r] - cost[r]);
  return out;
}

function leader(s: GameState, except: number): number {
  let best = -1;
  let bestVp = -1;
  for (let p = 0; p < s.playerCount; p++) {
    if (p === except) continue;
    const vp = publicVictoryPoints(s, p) + handSize(s.players[p].hand) * 0.05;
    if (vp > bestVp) {
      best = p;
      bestVp = vp;
    }
  }
  return best;
}

/* ------------------------------------------------------------- decisions */

function fogMove(s: GameState, p: number): Action {
  const lead = leader(s, p);
  let best = { tile: -1, score: -Infinity };
  for (const tile of s.board.tiles) {
    if (tile.id === s.fogTile) continue;
    let score = 0;
    for (const v of tile.vertices) {
      const b = s.buildings[v];
      if (!b) continue;
      const weight = b.kind === "beacon" ? 2 : 1;
      if (b.owner === p) score -= 8 * weight;
      else score += pips(tile.number) * weight * (b.owner === lead ? 1.6 : 1);
    }
    score += Math.random() * 0.1;
    if (score > best.score) best = { tile: tile.id, score };
  }
  const targets = stealTargets(s, best.tile, p);
  let victim: number | null = null;
  if (targets.length) {
    victim = targets.reduce((a, b) =>
      publicVictoryPoints(s, b) * 2 + handSize(s.players[b].hand) > publicVictoryPoints(s, a) * 2 + handSize(s.players[a].hand) ? b : a
    );
  }
  return { type: "moveFog", player: p, tile: best.tile, victim };
}

function discard(s: GameState, p: number): Action {
  const need = s.pendingDiscard[p];
  const hand = { ...s.players[p].hand };
  const goal = chooseGoal(s, p);
  const keep = goalCost(goal);
  const cards = emptyHand();
  for (let i = 0; i < need; i++) {
    let pick: Resource | null = null;
    let pickScore = -Infinity;
    for (const r of RESOURCES) {
      if (hand[r] <= 0) continue;
      const score = hand[r] - keep[r] * 1.5;
      if (score > pickScore) {
        pick = r;
        pickScore = score;
      }
    }
    hand[pick!]--;
    cards[pick!]++;
  }
  return { type: "discard", player: p, cards };
}

function respond(s: GameState, p: number, level: BotLevel): Action {
  const t = s.trade!;
  const no: Action = { type: "respondTrade", player: p, accept: false };
  const hand = s.players[p].hand;
  if (!canAfford(hand, t.get)) return no;
  const theirVp = publicVictoryPoints(s, t.from);
  if (theirVp >= 8) return no;
  if (level === "easy") return { type: "respondTrade", player: p, accept: Math.random() < 0.35 };
  // Enough haggling: a player fishing with offer after offer gets nothing more this turn.
  if (s.offersThisTurn > 3) return no;
  const goal = chooseGoal(s, p);
  const spare = surplus(hand, goal);
  const need = missing(hand, goalCost(goal));
  const givesOnlySpare = RESOURCES.every((r) => t.get[r] <= spare[r]);
  const getsNeeded = RESOURCES.some((r) => t.give[r] > 0 && need[r] > 0);
  if (!givesOnlySpare || !getsNeeded) return no;
  // Against anyone clearly ahead (2+ visible Glow, or 7+), only a swap in our favour.
  const myVp = victoryPoints(s, p);
  const ahead = theirVp >= myVp + 2 || theirVp >= 7;
  const gain = handSize(t.give) - handSize(t.get);
  if (ahead && gain < 1) return no;
  return { type: "respondTrade", player: p, accept: gain >= 0 };
}

function setupMove(s: GameState, p: number, level: BotLevel): Action {
  if (s.setup.step === "lantern") {
    return { type: "build", player: p, kind: "lantern", at: bestLanternSpot(s, p, level)! };
  }
  const from = s.setup.lastLantern!;
  const roads = legalRoadSpots(s, p);
  let best = roads[0];
  let bestScore = -Infinity;
  for (const e of roads) {
    const edge = s.board.edges[e];
    const next = edge.a === from ? edge.b : edge.a;
    let score = 0;
    for (const n of s.board.vertices[next].neighbors) {
      if (n === from || s.buildings[n] || s.board.vertices[n].neighbors.some((m) => s.buildings[m])) continue;
      score = Math.max(score, vertexValue(s, p, n));
    }
    score += Math.random() * 0.2;
    if (score > bestScore) {
      best = e;
      bestScore = score;
    }
  }
  return { type: "build", player: p, kind: "road", at: best };
}

function mainMove(s: GameState, p: number, level: BotLevel): Action {
  const pl = s.players[p];
  const hand = pl.hand;

  // Own trade offer: settle it.
  if (s.trade && s.trade.from === p) {
    const accepted = s.trade.responses.findIndex((r) => r === "accept");
    if (accepted >= 0) return { type: "acceptOffer", player: p, partner: accepted };
    return { type: "cancelTrade", player: p };
  }

  // Omens.
  if (!s.omenPlayedThisTurn) {
    const goal = chooseGoal(s, p);
    const need = missing(hand, goalCost(goal));
    if (pl.omens.includes("windfall") && handSize(need) > 0) {
      const picks: Resource[] = [];
      for (const r of RESOURCES) for (let i = 0; i < need[r] && picks.length < 2; i++) if (s.bank[r] > picks.filter((x) => x === r).length) picks.push(r);
      while (picks.length < 2) picks.push(RESOURCES.reduce((a, b) => (s.bank[b] > s.bank[a] ? b : a)));
      return { type: "playOmen", player: p, omen: "windfall", resources: picks };
    }
    if (pl.omens.includes("tithe") && handSize(need) > 0) {
      const r = RESOURCES.reduce((a, b) => (need[b] > need[a] ? b : a));
      return { type: "playOmen", player: p, omen: "tithe", resources: [r] };
    }
    if (pl.omens.includes("crew") && pl.roadsLeft > 0 && roadPlan(s, p)) {
      return { type: "playOmen", player: p, omen: "crew" };
    }
    if (pl.omens.includes("warden")) {
      const onMe = s.board.tiles[s.fogTile].vertices.some((v) => s.buildings[v]?.owner === p);
      const holder = s.nightWatch;
      const chase = pl.wardensPlayed >= 2 && (holder === null || (holder !== p && s.players[holder].wardensPlayed <= pl.wardensPlayed));
      // A Warden is never wasted: it moves the Fog onto a rival, steals, and counts toward the Night Watch.
      const worthIt = level === "normal" && s.board.tiles.some((t) => t.id !== s.fogTile && stealTargets(s, t.id, p).length > 0);
      if (onMe || chase || worthIt) return { type: "playOmen", player: p, omen: "warden" };
    }
  }

  // Build.
  if (pl.beaconsLeft > 0 && canAfford(hand, COSTS.beacon)) {
    const v = bestBeaconSpot(s, p);
    if (v !== null) return { type: "build", player: p, kind: "beacon", at: v };
  }
  if (pl.lanternsLeft > 0 && canAfford(hand, COSTS.lantern)) {
    const v = bestLanternSpot(s, p, level);
    if (v !== null) return { type: "build", player: p, kind: "lantern", at: v };
  }
  const goal = chooseGoal(s, p);
  if (pl.roadsLeft > 0 && canAfford(hand, COSTS.road)) {
    const wantRoad = goal === "road" || (goal !== "lantern" && hand.wood >= 2 && hand.stone >= 2);
    const contest = s.longestRoad !== p && Math.max(...s.roadLengths) >= 4 && s.roadLengths[p] >= Math.max(...s.roadLengths) - 1;
    if (wantRoad || contest || (legalLanternSpots(s, p).length === 0 && pl.lanternsLeft > 0)) {
      const plan = roadPlan(s, p);
      if (plan) return { type: "build", player: p, kind: "road", at: plan.edge };
    }
  }
  const spareForOmen = RESOURCES.every((r) => surplus(hand, goal)[r] >= COSTS.omen[r]);
  if (s.deck.length && canAfford(hand, COSTS.omen) && (goal === "omen" || (handSize(hand) >= 7 && spareForOmen))) {
    return { type: "buyOmen", player: p };
  }

  // Trade toward the goal.
  const need = missing(hand, goalCost(goal));
  const spare = surplus(hand, goal);
  for (const r of RESOURCES) {
    if (need[r] <= 0 || s.bank[r] <= 0) continue;
    const give = RESOURCES.filter((g) => g !== r && spare[g] >= tradeRatio(s, p, g)).sort((a, b) => spare[b] - spare[a])[0];
    if (give) return { type: "bankTrade", player: p, give, get: r };
  }
  // Offer a swap only when one or two cards short, and only if the others hold enough cards to plausibly have it.
  const othersCards = s.players.reduce((n, pl2, i) => (i === p ? n : n + handSize(pl2.hand)), 0);
  if (level === "normal" && s.offersThisTurn < 1 && handSize(need) > 0 && handSize(need) <= 2 && othersCards >= 3) {
    const want = RESOURCES.find((r) => need[r] > 0)!;
    const give = RESOURCES.filter((g) => spare[g] > 0 && g !== want).sort((a, b) => spare[b] - spare[a])[0];
    if (give) {
      const offer = emptyHand();
      offer[give] = spare[give] >= 4 ? 2 : 1;
      const ask = emptyHand();
      ask[want] = 1;
      return { type: "offerTrade", player: p, give: offer, get: ask };
    }
  }
  // Holding more than 7 cards invites the Fog: trade the biggest pile down toward the goal.
  if (level === "normal" && handSize(hand) > 7) {
    const pile = RESOURCES.reduce((a, b) => (hand[b] > hand[a] ? b : a));
    const ratio = tradeRatio(s, p, pile);
    const want = RESOURCES.filter((r) => r !== pile && s.bank[r] > 0).sort((a, b) => need[b] - need[a] || hand[a] - hand[b])[0];
    if (hand[pile] >= ratio && want) return { type: "bankTrade", player: p, give: pile, get: want };
  }
  // Too many cards and nothing to do: dump into an Omen or a road to dodge the Fog.
  if (handSize(hand) > 7 && pl.roadsLeft > 0 && canAfford(hand, COSTS.road)) {
    const plan = roadPlan(s, p);
    if (plan) return { type: "build", player: p, kind: "road", at: plan.edge };
  }
  return { type: "endTurn", player: p };
}

/**
 * The next action for bot seat p, or null when the bot has nothing to do
 * (waiting on another player).
 */
export function botAction(s: GameState, p: number, level: BotLevel = "normal"): Action | null {
  switch (s.phase) {
    case "over":
      return null;
    case "setup":
      return s.setup.order[s.setup.pos] === p ? setupMove(s, p, level) : null;
    case "discard":
      return s.pendingDiscard[p] > 0 ? discard(s, p) : null;
    case "roll": {
      if (s.current !== p) return null;
      const pl = s.players[p];
      if (!s.omenPlayedThisTurn && pl.omens.includes("warden")) {
        const onMe = s.board.tiles[s.fogTile].vertices.some((v) => s.buildings[v]?.owner === p);
        if (onMe) return { type: "playOmen", player: p, omen: "warden" };
      }
      return { type: "roll", player: p };
    }
    case "fog":
      return s.current === p ? fogMove(s, p) : null;
    case "crew": {
      if (s.current !== p) return null;
      const plan = roadPlan(s, p);
      if (plan) return { type: "build", player: p, kind: "road", at: plan.edge };
      const any = legalRoadSpots(s, p)[0];
      return any !== undefined ? { type: "build", player: p, kind: "road", at: any } : { type: "endCrew", player: p };
    }
    case "main": {
      if (s.trade && s.trade.from !== p) {
        if (s.trade.responses[p] === "pending") return respond(s, p, level);
        return null;
      }
      if (s.current !== p) return null;
      if (s.trade && s.trade.from === p && s.trade.responses.includes("pending")) return null; // wait for answers
      return mainMove(s, p, level);
    }
  }
}
