import { generateBoard } from "./board";
import { Rng } from "./rng";
import { OMEN_NAME, RESOURCE_NAME } from "./terms";
import {
  COSTS,
  RESOURCES,
  VP_TO_WIN,
  emptyHand,
  handSize,
  type Action,
  type ApplyResult,
  type GameState,
  type Hand,
  type OmenKind,
  type Player,
  type Resource
} from "./types";

export const BANK_PER_RESOURCE = 19;

const DECK: OmenKind[] = [
  ...Array<OmenKind>(14).fill("warden"),
  ...Array<OmenKind>(5).fill("lamplighter"),
  ...Array<OmenKind>(2).fill("crew"),
  ...Array<OmenKind>(2).fill("windfall"),
  ...Array<OmenKind>(2).fill("tithe")
];

export interface NewGameOptions {
  names: string[];
  seed: number;
}

export function newGame({ names, seed }: NewGameOptions): GameState {
  if (names.length < 2 || names.length > 4) throw new Error("Lanternfall needs 2 to 4 players");
  const rng = new Rng(seed);
  const board = generateBoard(rng);
  const deck = rng.shuffle([...DECK]);
  const n = names.length;
  const players: Player[] = names.map((name) => ({
    name,
    hand: emptyHand(),
    omens: [],
    newOmens: [],
    wardensPlayed: 0,
    roadsLeft: 15,
    lanternsLeft: 5,
    beaconsLeft: 4
  }));
  const order = [...Array(n).keys(), ...[...Array(n).keys()].reverse()];
  const ash = board.tiles.find((t) => t.terrain === "ash")!;
  const bank = emptyHand();
  for (const r of RESOURCES) bank[r] = BANK_PER_RESOURCE;
  return {
    version: 1,
    playerCount: n,
    board,
    buildings: board.vertices.map(() => null),
    roads: board.edges.map(() => null),
    fogTile: ash.id,
    bank,
    deck,
    players,
    current: 0,
    phase: "setup",
    setup: { order, pos: 0, step: "lantern", lastLantern: null },
    turn: 0,
    dice: null,
    pendingDiscard: players.map(() => 0),
    fogReturn: "main",
    crewRoadsLeft: 0,
    omenPlayedThisTurn: false,
    longestRoad: null,
    roadLengths: players.map(() => 0),
    nightWatch: null,
    trade: null,
    winner: null,
    rng: rng.state,
    log: [{ turn: 0, player: null, text: "The fog settles over the isles. Place your first Lantern." }],
    lastProduction: null,
    seq: 0,
    offersThisTurn: 0
  };
}

/* ---------------------------------------------------------------- queries */

export function canAfford(hand: Hand, cost: Hand): boolean {
  return RESOURCES.every((r) => hand[r] >= cost[r]);
}

function vertexFreeByDistance(s: GameState, v: number): boolean {
  if (s.buildings[v]) return false;
  return s.board.vertices[v].neighbors.every((n) => !s.buildings[n]);
}

function hasOwnRoadAt(s: GameState, v: number, p: number): boolean {
  return s.board.vertices[v].edges.some((e) => s.roads[e] === p);
}

export function legalLanternSpots(s: GameState, p: number): number[] {
  const setup = s.phase === "setup";
  const out: number[] = [];
  for (const v of s.board.vertices) {
    if (!vertexFreeByDistance(s, v.id)) continue;
    if (!setup && !hasOwnRoadAt(s, v.id, p)) continue;
    out.push(v.id);
  }
  return out;
}

export function roadIsLegal(s: GameState, e: number, p: number): boolean {
  if (s.roads[e] !== null) return false;
  const edge = s.board.edges[e];
  if (s.phase === "setup") {
    return s.setup.lastLantern === edge.a || s.setup.lastLantern === edge.b;
  }
  for (const v of [edge.a, edge.b]) {
    const b = s.buildings[v];
    if (b && b.owner === p) return true;
    if (b && b.owner !== p) continue; // cannot extend through an opponent's light
    if (hasOwnRoadAt(s, v, p)) return true;
  }
  return false;
}

export function legalRoadSpots(s: GameState, p: number): number[] {
  return s.board.edges.filter((e) => roadIsLegal(s, e.id, p)).map((e) => e.id);
}

export function legalBeaconSpots(s: GameState, p: number): number[] {
  const out: number[] = [];
  s.buildings.forEach((b, v) => {
    if (b && b.owner === p && b.kind === "lantern") out.push(v);
  });
  return out;
}

/** Best bank ratio this player has for giving away resource r. */
export function tradeRatio(s: GameState, p: number, r: Resource): number {
  let ratio = 4;
  for (const v of s.board.vertices) {
    const b = s.buildings[v.id];
    if (!b || b.owner !== p || !v.harbor) continue;
    if (v.harbor === r) return 2;
    if (v.harbor === "any") ratio = 3;
  }
  return ratio;
}

export function publicVictoryPoints(s: GameState, p: number): number {
  let vp = 0;
  for (const b of s.buildings) if (b && b.owner === p) vp += b.kind === "beacon" ? 2 : 1;
  if (s.longestRoad === p) vp += 2;
  if (s.nightWatch === p) vp += 2;
  return vp;
}

export function hiddenVictoryPoints(s: GameState, p: number): number {
  const pl = s.players[p];
  return [...pl.omens, ...pl.newOmens].filter((o) => o === "lamplighter").length;
}

export function victoryPoints(s: GameState, p: number): number {
  return publicVictoryPoints(s, p) + hiddenVictoryPoints(s, p);
}

/** Players (other than p) with a light touching the tile who hold at least one card. */
export function stealTargets(s: GameState, tile: number, p: number): number[] {
  const set = new Set<number>();
  for (const v of s.board.tiles[tile].vertices) {
    const b = s.buildings[v];
    if (b && b.owner !== p && handSize(s.players[b.owner].hand) > 0) set.add(b.owner);
  }
  return [...set].sort((a, b) => a - b);
}

/** Longest continuous causeway for a player; opponents' lights cut the path. */
export function longestRoadLength(s: GameState, p: number): number {
  const { vertices, edges } = s.board;
  const used = new Set<number>();
  const dfs = (v: number, depth: number): number => {
    const b = s.buildings[v];
    if (depth > 0 && b && b.owner !== p) return 0;
    let best = 0;
    for (const e of vertices[v].edges) {
      if (s.roads[e] !== p || used.has(e)) continue;
      used.add(e);
      const edge = edges[e];
      const other = edge.a === v ? edge.b : edge.a;
      best = Math.max(best, 1 + dfs(other, depth + 1));
      used.delete(e);
    }
    return best;
  };
  let best = 0;
  for (const v of vertices) {
    if (!hasOwnRoadAt(s, v.id, p)) continue;
    best = Math.max(best, dfs(v.id, 0));
  }
  return best;
}

/** Which actions the given player may take right now, in broad strokes (used by UI and bots). */
export function whoMustAct(s: GameState): number[] {
  if (s.phase === "over") return [];
  if (s.phase === "discard") return s.pendingDiscard.map((n, i) => (n > 0 ? i : -1)).filter((i) => i >= 0);
  if (s.phase === "setup") return [s.setup.order[s.setup.pos]];
  if (s.phase === "main" && s.trade) {
    const pending = s.trade.responses.map((r, i) => (r === "pending" ? i : -1)).filter((i) => i >= 0);
    return [s.current, ...pending];
  }
  return [s.current];
}

/* ---------------------------------------------------------------- apply */

class RuleError extends Error {}
function fail(msg: string): never {
  throw new RuleError(msg);
}

function log(s: GameState, player: number | null, text: string) {
  s.log.push({ turn: s.turn, player, text });
  if (s.log.length > 80) s.log.splice(0, s.log.length - 80);
}

function pay(s: GameState, p: number, cost: Hand) {
  const hand = s.players[p].hand;
  if (!canAfford(hand, cost)) fail("Not enough resources");
  for (const r of RESOURCES) {
    hand[r] -= cost[r];
    s.bank[r] += cost[r];
  }
}

function fromBank(s: GameState, p: number, r: Resource, n: number) {
  const give = Math.min(n, s.bank[r]);
  s.bank[r] -= give;
  s.players[p].hand[r] += give;
  return give;
}

function updateLongestRoad(s: GameState) {
  s.roadLengths = s.players.map((_, p) => longestRoadLength(s, p));
  const holder = s.longestRoad;
  const max = Math.max(...s.roadLengths);
  if (holder !== null && s.roadLengths[holder] >= 5 && s.roadLengths[holder] >= max) return;
  const leaders = s.roadLengths.map((len, p) => (len === max && len >= 5 ? p : -1)).filter((p) => p >= 0);
  const next = leaders.length === 1 ? leaders[0] : null;
  if (next !== holder) {
    if (next !== null) log(s, next, `${s.players[next].name} claims the Longest Causeway (${max}).`);
    else if (holder !== null) log(s, holder, `${s.players[holder].name} loses the Longest Causeway.`);
  }
  s.longestRoad = next;
}

function updateNightWatch(s: GameState, p: number) {
  const count = s.players[p].wardensPlayed;
  if (count < 3) return;
  const holder = s.nightWatch;
  if (holder === p) return;
  if (holder === null || count > s.players[holder].wardensPlayed) {
    s.nightWatch = p;
    log(s, p, `${s.players[p].name} takes command of the Night Watch.`);
  }
}

function checkWin(s: GameState) {
  if (s.phase === "setup" || s.phase === "over") return;
  if (victoryPoints(s, s.current) >= VP_TO_WIN) {
    s.winner = s.current;
    s.phase = "over";
    s.trade = null;
    log(s, s.current, `${s.players[s.current].name} lights the isles and wins with ${victoryPoints(s, s.current)} Glow!`);
  }
}

function produce(s: GameState, roll: number) {
  const owed: Hand[] = s.players.map(() => emptyHand());
  for (const tile of s.board.tiles) {
    if (tile.number !== roll || tile.id === s.fogTile || tile.terrain === "ash") continue;
    for (const v of tile.vertices) {
      const b = s.buildings[v];
      if (b) owed[b.owner][tile.terrain] += b.kind === "beacon" ? 2 : 1;
    }
  }
  const gains: Hand[] = s.players.map(() => emptyHand());
  for (const r of RESOURCES) {
    const claimants = owed.map((h, p) => (h[r] > 0 ? p : -1)).filter((p) => p >= 0);
    if (claimants.length === 0) continue;
    const total = claimants.reduce((sum, p) => sum + owed[p][r], 0);
    if (total <= s.bank[r]) {
      for (const p of claimants) gains[p][r] = fromBank(s, p, r, owed[p][r]);
    } else if (claimants.length === 1) {
      gains[claimants[0]][r] = fromBank(s, claimants[0], r, owed[claimants[0]][r]);
      log(s, null, `The bank runs low on ${RESOURCE_NAME[r]}.`);
    } else {
      log(s, null, `The bank can't cover everyone's ${RESOURCE_NAME[r]}, so nobody gets any.`);
    }
  }
  s.lastProduction = { roll, gains };
  s.players.forEach((pl, p) => {
    const g = gains[p];
    const parts = RESOURCES.filter((r) => g[r] > 0).map((r) => `${g[r]} ${RESOURCE_NAME[r]}`);
    if (parts.length) log(s, p, `${pl.name} gathers ${parts.join(", ")}.`);
  });
}

function startFog(s: GameState, returnTo: "roll" | "main") {
  s.fogReturn = returnTo;
  s.phase = "fog";
}

function validHand(h: unknown): h is Hand {
  if (!h || typeof h !== "object") return false;
  return RESOURCES.every((r) => Number.isInteger((h as Hand)[r]) && (h as Hand)[r] >= 0);
}

function isResource(r: unknown): r is Resource {
  return typeof r === "string" && (RESOURCES as readonly string[]).includes(r);
}

/** Why an action is refused, by the phase the game is in. */
const PHASE_BLOCK: Record<GameState["phase"], string> = {
  setup: "Finish placing your setup pieces first",
  roll: "Roll the dice first",
  discard: "Waiting for cards to be dropped",
  fog: "Move the Fog first",
  crew: "Place your free Causeways first",
  main: "You've already rolled this turn",
  over: "The game is over"
};

function requireTurn(s: GameState, p: number, ...phases: GameState["phase"][]) {
  if (p !== s.current) fail("It's not your turn");
  if (!phases.includes(s.phase)) fail(PHASE_BLOCK[s.phase]);
}

function giveSetupResources(s: GameState, p: number, v: number) {
  const gained: string[] = [];
  for (const t of s.board.vertices[v].tiles) {
    const tile = s.board.tiles[t];
    if (tile.terrain === "ash") continue;
    if (fromBank(s, p, tile.terrain, 1)) gained.push(RESOURCE_NAME[tile.terrain]);
  }
  if (gained.length) log(s, p, `${s.players[p].name} starts with ${gained.join(", ")}.`);
}

function applyBuild(s: GameState, a: Extract<Action, { type: "build" }>) {
  const p = a.player;
  const pl = s.players[p];
  if (!Number.isInteger(a.at)) fail("Bad location");

  if (s.phase === "setup") {
    if (s.setup.order[s.setup.pos] !== p) fail("It's not your turn to place");
    if (a.kind === "lantern") {
      if (s.setup.step !== "lantern") fail("Place a Causeway next");
      if (!legalLanternSpots(s, p).includes(a.at)) fail("A Lantern needs empty corners on every side");
      s.buildings[a.at] = { owner: p, kind: "lantern" };
      pl.lanternsLeft--;
      s.setup.lastLantern = a.at;
      s.setup.step = "road";
      log(s, p, `${pl.name} lights a Lantern.`);
      if (s.setup.pos >= s.playerCount) giveSetupResources(s, p, a.at);
      return;
    }
    if (a.kind === "road") {
      if (s.setup.step !== "road") fail("Place a Lantern first");
      if (!roadIsLegal(s, a.at, p)) fail("The Causeway must touch the Lantern you just placed");
      s.roads[a.at] = p;
      pl.roadsLeft--;
      s.setup.pos++;
      s.setup.step = "lantern";
      s.setup.lastLantern = null;
      updateLongestRoad(s);
      if (s.setup.pos >= s.setup.order.length) {
        s.phase = "roll";
        s.current = 0;
        s.turn = 1;
        log(s, null, `Setup done. ${s.players[0].name} rolls first.`);
      } else {
        s.current = s.setup.order[s.setup.pos];
      }
      return;
    }
    fail("Only Lanterns and Causeways during setup");
  }

  if (a.kind === "road" && s.phase === "crew") {
    if (p !== s.current) fail("It's not your turn");
    if (pl.roadsLeft <= 0) fail("No Causeways left");
    if (!roadIsLegal(s, a.at, p)) fail("A Causeway must connect to your network");
    s.roads[a.at] = p;
    pl.roadsLeft--;
    s.crewRoadsLeft--;
    log(s, p, `${pl.name}'s crew lays a Causeway.`);
    updateLongestRoad(s);
    if (s.crewRoadsLeft <= 0 || pl.roadsLeft <= 0 || legalRoadSpots(s, p).length === 0) {
      s.crewRoadsLeft = 0;
      s.phase = "main";
    }
    return;
  }

  requireTurn(s, p, "main");
  if (a.kind === "road") {
    if (pl.roadsLeft <= 0) fail("No Causeways left");
    if (!roadIsLegal(s, a.at, p)) fail("A Causeway must connect to your network");
    pay(s, p, COSTS.road);
    s.roads[a.at] = p;
    pl.roadsLeft--;
    log(s, p, `${pl.name} builds a Causeway.`);
    updateLongestRoad(s);
  } else if (a.kind === "lantern") {
    if (pl.lanternsLeft <= 0) fail("No Lanterns left");
    if (!legalLanternSpots(s, p).includes(a.at)) fail("A Lantern needs your Causeway and empty corners on every side");
    pay(s, p, COSTS.lantern);
    s.buildings[a.at] = { owner: p, kind: "lantern" };
    pl.lanternsLeft--;
    log(s, p, `${pl.name} lights a Lantern.`);
    updateLongestRoad(s);
  } else if (a.kind === "beacon") {
    if (pl.beaconsLeft <= 0) fail("No Beacons left");
    if (!legalBeaconSpots(s, p).includes(a.at)) fail("A Beacon replaces one of your Lanterns");
    pay(s, p, COSTS.beacon);
    s.buildings[a.at] = { owner: p, kind: "beacon" };
    pl.beaconsLeft--;
    pl.lanternsLeft++;
    log(s, p, `${pl.name} raises a Beacon.`);
  } else {
    fail("Unknown building");
  }
}

function step(s: GameState, a: Action) {
  if (s.phase === "over") fail("The game is over");
  if (!Number.isInteger(a.player) || a.player < 0 || a.player >= s.playerCount) fail("Unknown player");
  const p = a.player;
  const pl = s.players[p];

  switch (a.type) {
    case "build":
      applyBuild(s, a);
      break;

    case "roll": {
      requireTurn(s, p, "roll");
      const rng = new Rng(s.rng);
      const d1 = rng.int(6) + 1;
      const d2 = rng.int(6) + 1;
      s.rng = rng.state;
      s.dice = [d1, d2];
      const roll = d1 + d2;
      log(s, p, `${pl.name} rolls ${roll}.`);
      if (roll === 7) {
        s.lastProduction = { roll, gains: s.players.map(() => emptyHand()) };
        s.pendingDiscard = s.players.map((x) => {
          const n = handSize(x.hand);
          return n > 7 ? Math.floor(n / 2) : 0;
        });
        log(s, p, "The Fog rolls in.");
        if (s.pendingDiscard.some((n) => n > 0)) s.phase = "discard";
        else startFog(s, "main");
      } else {
        produce(s, roll);
        s.phase = "main";
      }
      break;
    }

    case "discard": {
      if (s.phase !== "discard") fail("No discard is due");
      const need = s.pendingDiscard[p];
      if (!need) fail("You don't need to discard");
      if (!validHand(a.cards)) fail("Bad cards");
      if (handSize(a.cards) !== need) fail(`Discard exactly ${need}`);
      pay(s, p, a.cards);
      s.pendingDiscard[p] = 0;
      log(s, p, `${pl.name} drops ${need} cards to the fog.`);
      if (s.pendingDiscard.every((n) => n === 0)) startFog(s, "main");
      break;
    }

    case "moveFog": {
      requireTurn(s, p, "fog");
      if (!Number.isInteger(a.tile) || a.tile < 0 || a.tile >= s.board.tiles.length) fail("Unknown tile");
      if (a.tile === s.fogTile) fail("The Fog must move to a new tile");
      const targets = stealTargets(s, a.tile, p);
      if (targets.length > 0 && (a.victim === null || !targets.includes(a.victim))) fail("Choose a player to steal from");
      if (targets.length === 0 && a.victim !== null) fail("Nobody there to steal from");
      s.fogTile = a.tile;
      log(s, p, `${pl.name} moves the Fog.`);
      if (a.victim !== null) {
        const victim = s.players[a.victim];
        const pool: Resource[] = [];
        for (const r of RESOURCES) for (let i = 0; i < victim.hand[r]; i++) pool.push(r);
        const rng = new Rng(s.rng);
        const r = pool[rng.int(pool.length)];
        s.rng = rng.state;
        victim.hand[r]--;
        pl.hand[r]++;
        log(s, p, `${pl.name} steals a card from ${victim.name}.`);
      }
      s.phase = s.fogReturn;
      break;
    }

    case "buyOmen": {
      requireTurn(s, p, "main");
      if (s.deck.length === 0) fail("No Omens left");
      pay(s, p, COSTS.omen);
      const card = s.deck.pop()!;
      pl.newOmens.push(card);
      log(s, p, `${pl.name} draws an Omen.`);
      break;
    }

    case "playOmen": {
      if (p !== s.current) fail("It's not your turn");
      if (s.omenPlayedThisTurn) fail("Only one Omen per turn");
      const allowed = a.omen === "warden" ? ["roll", "main"] : ["main"];
      if (!allowed.includes(s.phase)) fail("You can't play that now");
      const idx = pl.omens.indexOf(a.omen);
      if (idx < 0) fail("You don't hold that Omen (new Omens wait a turn)");
      if (a.omen === "windfall") {
        const res = a.resources ?? [];
        if (res.length !== 2 || !res.every(isResource)) fail("Choose 2 resources");
        const need = emptyHand();
        for (const r of res) need[r]++;
        if (!RESOURCES.every((r) => s.bank[r] >= need[r])) fail("The bank doesn't have those");
        for (const r of res) fromBank(s, p, r, 1);
        log(s, p, `${pl.name} plays Windfall for ${res.map((r) => RESOURCE_NAME[r]).join(" and ")}.`);
      } else if (a.omen === "tithe") {
        const r = a.resources?.[0];
        if (!isResource(r)) fail("Name a resource");
        let total = 0;
        s.players.forEach((other, i) => {
          if (i === p) return;
          total += other.hand[r];
          pl.hand[r] += other.hand[r];
          other.hand[r] = 0;
        });
        log(s, p, `${pl.name} plays Tithe and collects ${total} ${RESOURCE_NAME[r]}.`);
      } else if (a.omen === "crew") {
        if (pl.roadsLeft <= 0 || legalRoadSpots(s, p).length === 0) fail("Nowhere to build a Causeway");
        s.crewRoadsLeft = Math.min(2, pl.roadsLeft);
        s.phase = "crew";
        log(s, p, `${pl.name} plays Causeway Crew.`);
      } else if (a.omen === "warden") {
        pl.wardensPlayed++;
        log(s, p, `${pl.name} sends a Warden.`);
        updateNightWatch(s, p);
        startFog(s, s.phase === "roll" ? "roll" : "main");
      } else {
        fail("Unknown Omen");
      }
      pl.omens.splice(idx, 1);
      s.omenPlayedThisTurn = true;
      break;
    }

    case "bankTrade": {
      requireTurn(s, p, "main");
      if (!isResource(a.give) || !isResource(a.get) || a.give === a.get) fail("Bad trade");
      const ratio = tradeRatio(s, p, a.give);
      if (pl.hand[a.give] < ratio) fail(`You need ${ratio} ${RESOURCE_NAME[a.give]}`);
      if (s.bank[a.get] < 1) fail("The bank is out of that");
      pl.hand[a.give] -= ratio;
      s.bank[a.give] += ratio;
      fromBank(s, p, a.get, 1);
      log(s, p, `${pl.name} trades ${ratio} ${RESOURCE_NAME[a.give]} for 1 ${RESOURCE_NAME[a.get]}.`);
      break;
    }

    case "offerTrade": {
      requireTurn(s, p, "main");
      if (!validHand(a.give) || !validHand(a.get)) fail("Bad offer");
      if (handSize(a.give) === 0 || handSize(a.get) === 0) fail("Both sides need something");
      if (RESOURCES.some((r) => a.give[r] > 0 && a.get[r] > 0)) fail("Don't trade a resource for itself");
      if (!canAfford(pl.hand, a.give)) fail("You don't have those");
      s.trade = {
        from: p,
        give: { ...a.give },
        get: { ...a.get },
        responses: s.players.map((_, i) => (i === p ? "self" : "pending"))
      };
      s.offersThisTurn++;
      break;
    }

    case "respondTrade": {
      if (s.phase !== "main" || !s.trade) fail("No open offer");
      if (p === s.trade.from) fail("That's your own offer");
      if (s.trade.responses[p] !== "pending") fail("Already answered");
      if (a.accept && !canAfford(pl.hand, s.trade.get)) fail("You don't have what they want");
      s.trade.responses[p] = a.accept ? "accept" : "decline";
      if (s.trade.responses.every((r) => r === "decline" || r === "self")) {
        log(s, s.trade.from, `Nobody takes ${s.players[s.trade.from].name}'s offer.`);
        s.trade = null;
      }
      break;
    }

    case "acceptOffer": {
      requireTurn(s, p, "main");
      const t = s.trade;
      if (!t) fail("No open offer");
      const q = a.partner;
      if (t.responses[q] !== "accept") fail("They haven't accepted");
      const partner = s.players[q];
      if (!canAfford(pl.hand, t.give) || !canAfford(partner.hand, t.get)) fail("Someone no longer has the cards");
      for (const r of RESOURCES) {
        pl.hand[r] += t.get[r] - t.give[r];
        partner.hand[r] += t.give[r] - t.get[r];
      }
      log(s, p, `${pl.name} trades with ${partner.name}.`);
      s.trade = null;
      break;
    }

    case "cancelTrade": {
      if (!s.trade || s.trade.from !== p) fail("No offer of yours to cancel");
      s.trade = null;
      break;
    }

    case "endCrew": {
      requireTurn(s, p, "crew");
      s.crewRoadsLeft = 0;
      s.phase = "main";
      break;
    }

    case "endTurn": {
      requireTurn(s, p, "main");
      pl.omens.push(...pl.newOmens);
      pl.newOmens = [];
      s.trade = null;
      s.dice = null;
      s.omenPlayedThisTurn = false;
      s.offersThisTurn = 0;
      s.current = (s.current + 1) % s.playerCount;
      s.turn++;
      s.phase = "roll";
      break;
    }

    default:
      fail("Unknown action");
  }
  checkWin(s);
}

/** Copies everything except the board, which never changes after setup. */
export function cloneState(state: GameState): GameState {
  const { board, ...rest } = state;
  return { ...structuredClone(rest), board };
}

export function apply(state: GameState, action: Action): ApplyResult {
  const s = cloneState(state);
  try {
    step(s, action);
  } catch (err) {
    if (err instanceof RuleError) return { ok: false, error: err.message };
    throw err;
  }
  s.seq++;
  return { ok: true, state: s };
}

/** Apply or throw: convenient for tests and bots. */
export function mustApply(state: GameState, action: Action): GameState {
  const r = apply(state, action);
  if (!r.ok) throw new Error(`${action.type}: ${r.error}`);
  return r.state;
}

export { OMEN_NAME };
