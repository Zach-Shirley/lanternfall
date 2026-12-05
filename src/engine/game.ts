import { generateBoard } from "./board";
import { Rng } from "./rng";
import { DEV_NAME, RESOURCE_NAME } from "./terms";
import {
  COSTS,
  DEFAULT_OPTIONS,
  RESOURCES,
  normalizeOptions,
  emptyHand,
  handSize,
  type Action,
  type ApplyResult,
  type GameState,
  type Hand,
  type DevKind,
  type GameOptions,
  type GameStats,
  type Player,
  type Resource
} from "./types";

/** Bank cards per resource: 19 for 2-4 players, 24 on the 5-6 player island. */
export const BANK_PER_RESOURCE = 19;
export const BANK_PER_RESOURCE_LARGE = 24;

function deckFor(large: boolean): DevKind[] {
  const k = large ? 1 : 0;
  return [
    ...Array<DevKind>(14 + 6 * k).fill("knight"),
    ...Array<DevKind>(5).fill("victoryPoint"),
    ...Array<DevKind>(2 + k).fill("roadBuilding"),
    ...Array<DevKind>(2 + k).fill("yearOfPlenty"),
    ...Array<DevKind>(2 + k).fill("monopoly")
  ];
}

export function emptyStats(n: number): GameStats {
  const z = () => Array<number>(n).fill(0);
  return { rolls: Array<number>(13).fill(0), produced: z(), blocked: z(), stolen: z(), lostToSteals: z(), discarded: z(), playerTrades: z(), bankTrades: z(), devBought: z() };
}

export interface NewGameOptions {
  names: string[];
  seed: number;
  options?: Partial<GameOptions>;
}

/** The game's table options, with defaults for saves made before options existed. */
export function optionsOf(s: GameState): GameOptions {
  return s.options ?? DEFAULT_OPTIONS;
}

export function newGame({ names, seed, options }: NewGameOptions): GameState {
  if (names.length < 2 || names.length > 6) throw new Error("Hex Settlers needs 2 to 6 players");
  const large = names.length >= 5;
  const rng = new Rng(seed);
  const board = generateBoard(rng, large ? "large" : "standard", options?.balancedMap === true);
  const deck = rng.shuffle(deckFor(large));
  const n = names.length;
  const players: Player[] = names.map((name) => ({
    name,
    hand: emptyHand(),
    devCards: [],
    newDevCards: [],
    knightsPlayed: 0,
    roadsLeft: 15,
    settlementsLeft: 5,
    citiesLeft: 4
  }));
  const order = [...Array(n).keys(), ...[...Array(n).keys()].reverse()];
  const desert = board.tiles.find((t) => t.terrain === "desert")!;
  const bank = emptyHand();
  for (const r of RESOURCES) bank[r] = large ? BANK_PER_RESOURCE_LARGE : BANK_PER_RESOURCE;
  return {
    version: 1,
    playerCount: n,
    board,
    buildings: board.vertices.map(() => null),
    roads: board.edges.map(() => null),
    robberTile: desert.id,
    bank,
    deck,
    players,
    current: 0,
    phase: "setup",
    setup: { order, pos: 0, step: "settlement", lastSettlement: null },
    turn: 0,
    dice: null,
    pendingDiscard: players.map(() => 0),
    robberReturn: "main",
    freeRoadsLeft: 0,
    devPlayedThisTurn: false,
    longestRoad: null,
    roadLengths: players.map(() => 0),
    largestArmy: null,
    trade: null,
    winner: null,
    rng: rng.state,
    log: [{ turn: 0, player: null, text: "Place your first settlement and road." }],
    lastProduction: null,
    seq: 0,
    offersThisTurn: 0,
    options: normalizeOptions(options),
    diceDeck: [],
    stats: emptyStats(n)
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

export function legalSettlementSpots(s: GameState, p: number): number[] {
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
    return s.setup.lastSettlement === edge.a || s.setup.lastSettlement === edge.b;
  }
  for (const v of [edge.a, edge.b]) {
    const b = s.buildings[v];
    if (b && b.owner === p) return true;
    if (b && b.owner !== p) continue; // cannot extend through an opponent's building
    if (hasOwnRoadAt(s, v, p)) return true;
  }
  return false;
}

export function legalRoadSpots(s: GameState, p: number): number[] {
  return s.board.edges.filter((e) => roadIsLegal(s, e.id, p)).map((e) => e.id);
}

export function legalCitySpots(s: GameState, p: number): number[] {
  const out: number[] = [];
  s.buildings.forEach((b, v) => {
    if (b && b.owner === p && b.kind === "settlement") out.push(v);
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
  for (const b of s.buildings) if (b && b.owner === p) vp += b.kind === "city" ? 2 : 1;
  if (s.longestRoad === p) vp += 2;
  if (s.largestArmy === p) vp += 2;
  return vp;
}

export function hiddenVictoryPoints(s: GameState, p: number): number {
  const pl = s.players[p];
  return [...pl.devCards, ...pl.newDevCards].filter((o) => o === "victoryPoint").length;
}

export function victoryPoints(s: GameState, p: number): number {
  return publicVictoryPoints(s, p) + hiddenVictoryPoints(s, p);
}

/**
 * Tiles the robber may move to. With the friendly robber, not next to anyone (other than the mover)
 * holding 2 or fewer visible points; if that rules out every tile, any tile is allowed.
 */
export function robberTiles(s: GameState, p: number): number[] {
  const all = s.board.tiles.filter((t) => t.id !== s.robberTile).map((t) => t.id);
  if (!optionsOf(s).friendlyRobber) return all;
  const shielded = (q: number) => q !== p && publicVictoryPoints(s, q) <= 2;
  const ok = all.filter((t) =>
    !s.board.tiles[t].vertices.some((v) => {
      const b = s.buildings[v];
      return b !== null && shielded(b.owner);
    })
  );
  return ok.length ? ok : all;
}

/** Players (other than p) with a building touching the tile who hold at least one card. */
export function stealTargets(s: GameState, tile: number, p: number): number[] {
  const set = new Set<number>();
  for (const v of s.board.tiles[tile].vertices) {
    const b = s.buildings[v];
    if (b && b.owner !== p && handSize(s.players[b.owner].hand) > 0) set.add(b.owner);
  }
  return [...set].sort((a, b) => a - b);
}

/** Longest continuous road for a player; opponents' buildings cut the path. */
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
  // Long enough for a whole game in the log panel, short enough to keep online updates small.
  if (s.log.length > 1200) s.log.splice(0, s.log.length - 1200);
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
    if (next !== null) log(s, next, `${s.players[next].name} claims the Longest Road (${max}).`);
    else if (holder !== null) log(s, holder, `${s.players[holder].name} loses the Longest Road.`);
  }
  s.longestRoad = next;
}

function updateLargestArmy(s: GameState, p: number) {
  const count = s.players[p].knightsPlayed;
  if (count < 3) return;
  const holder = s.largestArmy;
  if (holder === p) return;
  if (holder === null || count > s.players[holder].knightsPlayed) {
    s.largestArmy = p;
    log(s, p, `${s.players[p].name} takes command of the Largest Army.`);
  }
}

function checkWin(s: GameState) {
  // You can only win on your own turn; points from extra building count once your turn starts.
  if (s.phase === "setup" || s.phase === "over" || s.phase === "extraBuild") return;
  if (victoryPoints(s, s.current) >= optionsOf(s).vpToWin) {
    s.winner = s.current;
    s.phase = "over";
    s.trade = null;
    log(s, s.current, `${s.players[s.current].name} wins with ${victoryPoints(s, s.current)} victory points!`);
  }
}

function produce(s: GameState, roll: number) {
  const owed: Hand[] = s.players.map(() => emptyHand());
  for (const tile of s.board.tiles) {
    if (tile.number !== roll || tile.terrain === "desert") continue;
    for (const v of tile.vertices) {
      const b = s.buildings[v];
      if (!b) continue;
      const n = b.kind === "city" ? 2 : 1;
      if (tile.id === s.robberTile) s.stats.blocked[b.owner] += n;
      else owed[b.owner][tile.terrain] += n;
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
  gains.forEach((g, p) => (s.stats.produced[p] += handSize(g)));
  s.players.forEach((pl, p) => {
    const g = gains[p];
    const parts = RESOURCES.filter((r) => g[r] > 0).map((r) => `${g[r]} ${RESOURCE_NAME[r]}`);
    if (parts.length) log(s, p, `${pl.name} gathers ${parts.join(", ")}.`);
  });
}

function startRobber(s: GameState, returnTo: "roll" | "main") {
  s.robberReturn = returnTo;
  s.phase = "robber";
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
  robber: "Move the robber first",
  roadBuilding: "Place your free Roads first",
  extraBuild: "Only building and development cards between turns",
  main: "You've already rolled this turn",
  over: "The game is over"
};

function requireTurn(s: GameState, p: number, ...phases: GameState["phase"][]) {
  if (p !== s.current) fail("It's not your turn");
  if (!phases.includes(s.phase)) fail(PHASE_BLOCK[s.phase]);
}

/** Whether player q could build anything or buy a development card right now. */
export function canBuildAnything(s: GameState, q: number): boolean {
  const pl = s.players[q];
  const h = pl.hand;
  return (
    (pl.roadsLeft > 0 && canAfford(h, COSTS.road) && legalRoadSpots(s, q).length > 0) ||
    (pl.settlementsLeft > 0 && canAfford(h, COSTS.settlement) && legalSettlementSpots(s, q).length > 0) ||
    (pl.citiesLeft > 0 && canAfford(h, COSTS.city) && legalCitySpots(s, q).length > 0) ||
    (s.deck.length > 0 && canAfford(h, COSTS.dev))
  );
}

/**
 * After a turn (5-6 players): hand the extra building phase to the next player in order who could build,
 * skipping those who can't; once everyone has had the chance, the next player's turn starts.
 */
function nextBuilderOrTurn(s: GameState) {
  const from = s.extraBuildFrom ?? null;
  if (from !== null) {
    for (let q = (s.current + 1) % s.playerCount; q !== from; q = (q + 1) % s.playerCount) {
      if (canBuildAnything(s, q)) {
        s.current = q;
        s.phase = "extraBuild";
        return;
      }
    }
  }
  s.current = ((from ?? s.current) + 1) % s.playerCount;
  s.extraBuildFrom = null;
  s.dice = null;
  s.turn++;
  s.phase = "roll";
}

function giveSetupResources(s: GameState, p: number, v: number) {
  const gained: string[] = [];
  for (const t of s.board.vertices[v].tiles) {
    const tile = s.board.tiles[t];
    if (tile.terrain === "desert") continue;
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
    if (a.kind === "settlement") {
      if (s.setup.step !== "settlement") fail("Place a Road next");
      if (!legalSettlementSpots(s, p).includes(a.at)) fail("A Settlement needs empty corners on every side");
      s.buildings[a.at] = { owner: p, kind: "settlement" };
      pl.settlementsLeft--;
      s.setup.lastSettlement = a.at;
      s.setup.step = "road";
      log(s, p, `${pl.name} builds a settlement.`);
      if (s.setup.pos >= s.playerCount) giveSetupResources(s, p, a.at);
      return;
    }
    if (a.kind === "road") {
      if (s.setup.step !== "road") fail("Place a Settlement first");
      if (!roadIsLegal(s, a.at, p)) fail("The Road must touch the Settlement you just placed");
      s.roads[a.at] = p;
      pl.roadsLeft--;
      s.setup.pos++;
      s.setup.step = "settlement";
      s.setup.lastSettlement = null;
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
    fail("Only Settlements and Roads during setup");
  }

  if (a.kind === "road" && s.phase === "roadBuilding") {
    if (p !== s.current) fail("It's not your turn");
    if (pl.roadsLeft <= 0) fail("No Roads left");
    if (!roadIsLegal(s, a.at, p)) fail("A Road must connect to your network");
    s.roads[a.at] = p;
    pl.roadsLeft--;
    s.freeRoadsLeft--;
    log(s, p, `${pl.name} lays a free Road.`);
    updateLongestRoad(s);
    if (s.freeRoadsLeft <= 0 || pl.roadsLeft <= 0 || legalRoadSpots(s, p).length === 0) {
      s.freeRoadsLeft = 0;
      s.phase = "main";
    }
    return;
  }

  requireTurn(s, p, "main", "extraBuild");
  if (a.kind === "road") {
    if (pl.roadsLeft <= 0) fail("No Roads left");
    if (!roadIsLegal(s, a.at, p)) fail("A Road must connect to your network");
    pay(s, p, COSTS.road);
    s.roads[a.at] = p;
    pl.roadsLeft--;
    log(s, p, `${pl.name} builds a Road.`);
    updateLongestRoad(s);
  } else if (a.kind === "settlement") {
    if (pl.settlementsLeft <= 0) fail("No Settlements left");
    if (!legalSettlementSpots(s, p).includes(a.at)) fail("A Settlement needs your Road and empty corners on every side");
    pay(s, p, COSTS.settlement);
    s.buildings[a.at] = { owner: p, kind: "settlement" };
    pl.settlementsLeft--;
    log(s, p, `${pl.name} builds a settlement.`);
    updateLongestRoad(s);
  } else if (a.kind === "city") {
    if (pl.citiesLeft <= 0) fail("No Cities left");
    if (!legalCitySpots(s, p).includes(a.at)) fail("A City replaces one of your Settlements");
    pay(s, p, COSTS.city);
    s.buildings[a.at] = { owner: p, kind: "city" };
    pl.citiesLeft--;
    pl.settlementsLeft++;
    log(s, p, `${pl.name} raises a City.`);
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
      let d1: number;
      let d2: number;
      if (optionsOf(s).balancedDice) {
        // Deal from a shuffled deck of all 36 combinations; reshuffle with a few cards left so the end stays unpredictable.
        if (!s.diceDeck || s.diceDeck.length <= 4) {
          const full: number[] = [];
          for (let a1 = 1; a1 <= 6; a1++) for (let a2 = 1; a2 <= 6; a2++) full.push(a1 * 10 + a2);
          s.diceDeck = rng.shuffle(full);
        }
        const c = s.diceDeck.pop()!;
        d1 = Math.floor(c / 10);
        d2 = c % 10;
      } else {
        d1 = rng.int(6) + 1;
        d2 = rng.int(6) + 1;
      }
      s.rng = rng.state;
      s.dice = [d1, d2];
      const roll = d1 + d2;
      s.stats.rolls[roll]++;
      log(s, p, `${pl.name} rolls ${roll}.`);
      if (roll === 7) {
        s.lastProduction = { roll, gains: s.players.map(() => emptyHand()) };
        s.pendingDiscard = s.players.map((x) => {
          const n = handSize(x.hand);
          return n > 7 ? Math.floor(n / 2) : 0;
        });
        log(s, p, "A 7! The robber moves.");
        if (s.pendingDiscard.some((n) => n > 0)) s.phase = "discard";
        else startRobber(s, "main");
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
      s.stats.discarded[p] += need;
      s.pendingDiscard[p] = 0;
      log(s, p, `${pl.name} drops ${need} cards to the robber.`);
      if (s.pendingDiscard.every((n) => n === 0)) startRobber(s, "main");
      break;
    }

    case "moveRobber": {
      requireTurn(s, p, "robber");
      if (!Number.isInteger(a.tile) || a.tile < 0 || a.tile >= s.board.tiles.length) fail("Unknown tile");
      if (a.tile === s.robberTile) fail("The robber must move to a new tile");
      if (!robberTiles(s, p).includes(a.tile)) fail("Friendly robber: not next to a player with 2 or fewer points");
      const targets = stealTargets(s, a.tile, p);
      if (targets.length > 0 && (a.victim === null || !targets.includes(a.victim))) fail("Choose a player to steal from");
      if (targets.length === 0 && a.victim !== null) fail("Nobody there to steal from");
      s.robberTile = a.tile;
      log(s, p, `${pl.name} moves the robber.`);
      if (a.victim !== null) {
        const victim = s.players[a.victim];
        const pool: Resource[] = [];
        for (const r of RESOURCES) for (let i = 0; i < victim.hand[r]; i++) pool.push(r);
        const rng = new Rng(s.rng);
        const r = pool[rng.int(pool.length)];
        s.rng = rng.state;
        victim.hand[r]--;
        pl.hand[r]++;
        s.stats.stolen[p]++;
        s.stats.lostToSteals[a.victim]++;
        log(s, p, `${pl.name} steals a card from ${victim.name}.`);
      }
      s.phase = s.robberReturn;
      break;
    }

    case "buyDev": {
      requireTurn(s, p, "main", "extraBuild");
      if (s.deck.length === 0) fail("No development cards left");
      pay(s, p, COSTS.dev);
      const card = s.deck.pop()!;
      pl.newDevCards.push(card);
      s.stats.devBought[p]++;
      log(s, p, `${pl.name} buys a development card.`);
      break;
    }

    case "playDev": {
      if (p !== s.current) fail("It's not your turn");
      if (s.devPlayedThisTurn) fail("Only one development card per turn");
      const allowed = a.dev === "knight" ? ["roll", "main"] : ["main"];
      if (!allowed.includes(s.phase)) fail("You can't play that now");
      const idx = pl.devCards.indexOf(a.dev);
      if (idx < 0) fail("You don't hold that card (new cards wait a turn)");
      if (a.dev === "yearOfPlenty") {
        const res = a.resources ?? [];
        if (res.length !== 2 || !res.every(isResource)) fail("Choose 2 resources");
        const need = emptyHand();
        for (const r of res) need[r]++;
        if (!RESOURCES.every((r) => s.bank[r] >= need[r])) fail("The bank doesn't have those");
        for (const r of res) fromBank(s, p, r, 1);
        log(s, p, `${pl.name} plays Year of Plenty for ${res.map((r) => RESOURCE_NAME[r]).join(" and ")}.`);
      } else if (a.dev === "monopoly") {
        const r = a.resources?.[0];
        if (!isResource(r)) fail("Name a resource");
        let total = 0;
        s.players.forEach((other, i) => {
          if (i === p) return;
          total += other.hand[r];
          pl.hand[r] += other.hand[r];
          other.hand[r] = 0;
        });
        log(s, p, `${pl.name} plays Monopoly and collects ${total} ${RESOURCE_NAME[r]}.`);
      } else if (a.dev === "roadBuilding") {
        if (pl.roadsLeft <= 0 || legalRoadSpots(s, p).length === 0) fail("Nowhere to build a Road");
        s.freeRoadsLeft = Math.min(2, pl.roadsLeft);
        s.phase = "roadBuilding";
        log(s, p, `${pl.name} plays Road Building.`);
      } else if (a.dev === "knight") {
        pl.knightsPlayed++;
        log(s, p, `${pl.name} sends a Knight.`);
        updateLargestArmy(s, p);
        startRobber(s, s.phase === "roll" ? "roll" : "main");
      } else {
        fail("Unknown card");
      }
      pl.devCards.splice(idx, 1);
      s.devPlayedThisTurn = true;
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
      s.stats.bankTrades[p]++;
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
      s.stats.playerTrades[p]++;
      s.stats.playerTrades[q]++;
      const cards = (h: Hand) => RESOURCES.filter((r) => h[r] > 0).map((r) => `${h[r]} ${RESOURCE_NAME[r]}`).join(" + ");
      log(s, p, `${pl.name} trades ${cards(t.give)} to ${partner.name} for ${cards(t.get)}.`);
      s.trade = null;
      break;
    }

    case "cancelTrade": {
      if (!s.trade || s.trade.from !== p) fail("No offer of yours to cancel");
      s.trade = null;
      break;
    }

    case "endRoadBuilding": {
      requireTurn(s, p, "roadBuilding");
      s.freeRoadsLeft = 0;
      s.phase = "main";
      break;
    }

    case "endTurn": {
      requireTurn(s, p, "main", "extraBuild");
      // Cards bought now become playable from the player's next turn.
      pl.devCards.push(...pl.newDevCards);
      pl.newDevCards = [];
      if (s.phase === "main") {
        s.trade = null;
        s.devPlayedThisTurn = false;
        s.offersThisTurn = 0;
        s.extraBuildFrom = s.playerCount >= 5 ? s.current : null;
      }
      nextBuilderOrTurn(s);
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

export { DEV_NAME };
