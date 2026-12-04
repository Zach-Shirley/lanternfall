export const RESOURCES = ["wood", "stone", "silk", "grain", "silver"] as const;
export type Resource = (typeof RESOURCES)[number];
export type Terrain = Resource | "ash";
export type Hand = Record<Resource, number>;

export type OmenKind = "warden" | "lamplighter" | "crew" | "windfall" | "tithe";
export type HarborKind = Resource | "any";

export interface Tile {
  id: number;
  q: number;
  r: number;
  terrain: Terrain;
  /** Dice number, or null for the Ashflat. */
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
  kind: "lantern" | "beacon";
}

export interface Player {
  name: string;
  hand: Hand;
  /** Omens that can be played (bought before this turn). */
  omens: OmenKind[];
  /** Omens bought this turn: not playable until the next turn. */
  newOmens: OmenKind[];
  wardensPlayed: number;
  roadsLeft: number;
  lanternsLeft: number;
  beaconsLeft: number;
}

export type Phase = "setup" | "roll" | "discard" | "fog" | "main" | "crew" | "over";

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

export interface GameState {
  version: 1;
  playerCount: number;
  board: Board;
  buildings: (Building | null)[];
  roads: (number | null)[];
  fogTile: number;
  bank: Hand;
  deck: OmenKind[];
  players: Player[];
  current: number;
  phase: Phase;
  setup: { order: number[]; pos: number; step: "lantern" | "road"; lastLantern: number | null };
  turn: number;
  dice: [number, number] | null;
  pendingDiscard: number[];
  /** Phase to return to after the Fog moves (Warden before rolling returns to "roll"). */
  fogReturn: "roll" | "main";
  crewRoadsLeft: number;
  omenPlayedThisTurn: boolean;
  longestRoad: number | null;
  roadLengths: number[];
  nightWatch: number | null;
  trade: TradeOffer | null;
  winner: number | null;
  rng: number;
  log: LogEntry[];
  lastProduction: Production | null;
  /** Increments on every successful action, for UI animations and network revisions. */
  seq: number;
  /** Player trade offers made this turn (bots use it to stop pestering). */
  offersThisTurn: number;
}

export type Action =
  | { type: "build"; player: number; kind: "lantern" | "road" | "beacon"; at: number }
  | { type: "roll"; player: number }
  | { type: "discard"; player: number; cards: Hand }
  | { type: "moveFog"; player: number; tile: number; victim: number | null }
  | { type: "buyOmen"; player: number }
  | { type: "playOmen"; player: number; omen: Exclude<OmenKind, "lamplighter">; resources?: Resource[] }
  | { type: "bankTrade"; player: number; give: Resource; get: Resource }
  | { type: "offerTrade"; player: number; give: Hand; get: Hand }
  | { type: "respondTrade"; player: number; accept: boolean }
  | { type: "acceptOffer"; player: number; partner: number }
  | { type: "cancelTrade"; player: number }
  | { type: "endCrew"; player: number }
  | { type: "endTurn"; player: number };

export type ApplyResult = { ok: true; state: GameState } | { ok: false; error: string };

export function emptyHand(): Hand {
  return { wood: 0, stone: 0, silk: 0, grain: 0, silver: 0 };
}

export function handOf(partial: Partial<Hand>): Hand {
  return { ...emptyHand(), ...partial };
}

export function handSize(h: Hand): number {
  return h.wood + h.stone + h.silk + h.grain + h.silver;
}

export const COSTS = {
  road: handOf({ wood: 1, stone: 1 }),
  lantern: handOf({ wood: 1, stone: 1, silk: 1, grain: 1 }),
  beacon: handOf({ grain: 2, silver: 3 }),
  omen: handOf({ silk: 1, grain: 1, silver: 1 })
} as const;

export const VP_TO_WIN = 10;
