export const RESOURCES = ["wood", "brick", "wool", "grain", "ore"] as const;
export type Resource = (typeof RESOURCES)[number];
export type Terrain = Resource | "desert";
export type Hand = Record<Resource, number>;

export type DevKind = "knight" | "victoryPoint" | "roadBuilding" | "yearOfPlenty" | "monopoly";
export type HarborKind = Resource | "any";

export interface Tile {
  id: number;
  q: number;
  r: number;
  /** Centre in hex units, with the island centred on the origin. */
  x: number;
  y: number;
  terrain: Terrain;
  /** Dice number, or null for the Desert. */
  number: number | null;
  vertices: number[];
}

export interface Vertex {
  id: number;
  x: number;
  y: number;
  tiles: number[];
  edges: number[];
  neighbors: number[];
  harbor: HarborKind | null;
}

export interface Edge {
  id: number;
  a: number;
  b: number;
  tiles: number[];
}

export interface Harbor {
  edge: number;
  kind: HarborKind;
}

export interface Board {
  tiles: Tile[];
  vertices: Vertex[];
  edges: Edge[];
  harbors: Harbor[];
}

export interface Building {
  owner: number;
  kind: "settlement" | "city";
}

export interface Player {
  name: string;
  hand: Hand;
  /** Development cards that can be played (bought before this turn). */
  devCards: DevKind[];
  /** Development cards bought this turn: not playable until the next turn. */
  newDevCards: DevKind[];
  knightsPlayed: number;
  roadsLeft: number;
  settlementsLeft: number;
  citiesLeft: number;
}

/** "extraBuild": 5-6 players only. After each turn the others, in order, may build or buy a development card. */
export type Phase = "setup" | "roll" | "discard" | "robber" | "main" | "roadBuilding" | "extraBuild" | "over";

export interface TradeOffer {
  from: number;
  give: Hand;
  get: Hand;
  responses: ("pending" | "accept" | "decline" | "self")[];
}

export interface LogEntry {
  turn: number;
  player: number | null;
  text: string;
}

export interface Production {
  roll: number;
  gains: Hand[];
}

/** Running totals for the end-of-game stats screen. */
export interface GameStats {
  /** How often each total 2-12 was rolled (index = total). */
  rolls: number[];
  /** Cards each player collected from dice rolls. */
  produced: number[];
  /** Cards each player would have collected but the robber blocked. */
  blocked: number[];
  /** Cards each player stole with the robber. */
  stolen: number[];
  /** Cards each player lost to steals. */
  lostToSteals: number[];
  /** Cards each player discarded on a 7. */
  discarded: number[];
  /** Trades each player completed with another player. */
  playerTrades: number[];
  /** Trades each player made with the bank or a harbor. */
  bankTrades: number[];
  /** Development cards each player bought. */
  devBought: number[];
}

export interface GameState {
  version: 1;
  playerCount: number;
  board: Board;
  buildings: (Building | null)[];
  roads: (number | null)[];
  robberTile: number;
  bank: Hand;
  deck: DevKind[];
  players: Player[];
  current: number;
  phase: Phase;
  setup: { order: number[]; pos: number; step: "settlement" | "road"; lastSettlement: number | null };
  turn: number;
  dice: [number, number] | null;
  pendingDiscard: number[];
  /** Phase to return to after the robber moves (Knight before rolling returns to "roll"). */
  robberReturn: "roll" | "main";
  freeRoadsLeft: number;
  devPlayedThisTurn: boolean;
  longestRoad: number | null;
  roadLengths: number[];
  largestArmy: number | null;
  trade: TradeOffer | null;
  winner: number | null;
  rng: number;
  log: LogEntry[];
  lastProduction: Production | null;
  /** Increments on every successful action, for UI animations and network revisions. */
  seq: number;
  /** Player trade offers made this turn (bots use it to stop pestering). */
  offersThisTurn: number;
  /** During the extra building phase: whose turn it follows (current is the player building). */
  extraBuildFrom?: number | null;
  /** Table options chosen at the start (missing in older saves: defaults apply). */
  options?: GameOptions;
  /** Balanced dice: the rest of the shuffled 36-roll deck, as d1*10+d2. */
  diceDeck?: number[];
  stats: GameStats;
}

export type Action =
  | { type: "build"; player: number; kind: "settlement" | "road" | "city"; at: number }
  | { type: "roll"; player: number }
  | { type: "discard"; player: number; cards: Hand }
  | { type: "moveRobber"; player: number; tile: number; victim: number | null }
  | { type: "buyDev"; player: number }
  | { type: "playDev"; player: number; dev: Exclude<DevKind, "victoryPoint">; resources?: Resource[] }
  | { type: "bankTrade"; player: number; give: Resource; get: Resource }
  | { type: "offerTrade"; player: number; give: Hand; get: Hand }
  | { type: "respondTrade"; player: number; accept: boolean }
  | { type: "acceptOffer"; player: number; partner: number }
  | { type: "cancelTrade"; player: number }
  | { type: "endRoadBuilding"; player: number }
  | { type: "endTurn"; player: number };

export type ApplyResult = { ok: true; state: GameState } | { ok: false; error: string };

export function emptyHand(): Hand {
  return { wood: 0, brick: 0, wool: 0, grain: 0, ore: 0 };
}

export function handOf(partial: Partial<Hand>): Hand {
  return { ...emptyHand(), ...partial };
}

export function handSize(h: Hand): number {
  return h.wood + h.brick + h.wool + h.grain + h.ore;
}

export const COSTS = {
  road: handOf({ wood: 1, brick: 1 }),
  settlement: handOf({ wood: 1, brick: 1, wool: 1, grain: 1 }),
  city: handOf({ grain: 2, ore: 3 }),
  dev: handOf({ wool: 1, grain: 1, ore: 1 })
} as const;

export const VP_TO_WIN = 10;

export interface GameOptions {
  /** Victory points needed to win, 8 to 15. */
  vpToWin: number;
  /** The robber may not be placed next to a player with 2 or fewer visible points. */
  friendlyRobber: boolean;
  /** Rolls are dealt from a shuffled deck of all 36 dice combinations, so streaks are rarer. */
  balancedDice: boolean;
  /** Same-terrain tiles never touch and no corner is worth more than 12 pips. */
  balancedMap: boolean;
}

export const DEFAULT_OPTIONS: GameOptions = { vpToWin: VP_TO_WIN, friendlyRobber: false, balancedDice: false, balancedMap: false };

/** Clamp untrusted or partial options to legal values. */
export function normalizeOptions(o: Partial<GameOptions> | undefined): GameOptions {
  const vp = Number(o?.vpToWin);
  return {
    vpToWin: Number.isInteger(vp) && vp >= 8 && vp <= 15 ? vp : DEFAULT_OPTIONS.vpToWin,
    friendlyRobber: o?.friendlyRobber === true,
    balancedDice: o?.balancedDice === true,
    balancedMap: o?.balancedMap === true
  };
}
