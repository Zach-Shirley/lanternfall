import type { BotLevel } from "../bots/bot";
import { DEFAULT_OPTIONS, normalizeOptions, type Action, type GameOptions, type GameState } from "../engine/types";

export interface PlayerSession {
  roomCode: string;
  seat: number;
  token: string;
}

export type SeatKind = "human" | "bot" | "empty";

export interface PublicSeat {
  name: string;
  kind: SeatKind;
  connected: boolean;
  /** A bot is holding this seat for a human who dropped. */
  botForHuman: boolean;
  takeoverAt: number | null;
  isHost: boolean;
}

export interface RoomSettings {
  /** Number of seats, 2 to 6 (5-6 use the large island). Empty seats become bots at the start. */
  seats: number;
  level: BotLevel;
  /** Points to win, friendly robber, balanced dice. */
  options: GameOptions;
}

/** What a client sends to change settings: any subset, options included (the server merges and clamps). */
export type SettingsPatch = Partial<Omit<RoomSettings, "options">> & { options?: Partial<GameOptions> };

export interface RoomSnapshot {
  code: string;
  stage: "lobby" | "playing";
  you: number;
  seats: PublicSeat[];
  settings: RoomSettings;
  /** The game as this seat may see it: other hands are counts only. */
  view: GameState | null;
  revision: number;
}

export interface RoomConnection {
  session: PlayerSession;
  snapshot: RoomSnapshot;
}

export type AckResult<T> = { ok: true; data: T } | { ok: false; message: string };
export type Ack<T> = (result: AckResult<T>) => void;

export interface ClientToServerEvents {
  "room:create": (payload: { name: string; settings: SettingsPatch }, ack: Ack<RoomConnection>) => void;
  "room:join": (payload: { code: string; name: string }, ack: Ack<RoomConnection>) => void;
  "room:resume": (session: PlayerSession, ack: Ack<RoomConnection>) => void;
  "room:settings": (settings: SettingsPatch, ack: Ack<null>) => void;
  "room:start": (ack: Ack<null>) => void;
  /** Any game action; the server fills in the player from the seat. */
  "room:act": (action: Action, ack: Ack<null>) => void;
  "room:rematch": (ack: Ack<null>) => void;
  "room:leave": (ack: Ack<null>) => void;
}

export interface ServerToClientEvents {
  "room:state": (snapshot: RoomSnapshot) => void;
  "room:closed": (reason: string) => void;
}

export interface SocketData {
  session?: PlayerSession;
}

export const MAX_NAME_LENGTH = 14;

export function cleanName(name: unknown): string {
  if (typeof name !== "string") return "Player";
  const cleaned = name.replace(/[^\p{L}\p{N} _.'-]/gu, "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);
  return cleaned || "Player";
}

export function normalizeCode(code: unknown): string {
  return typeof code === "string" ? code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5) : "";
}

export function normalizeSettings(s: SettingsPatch | undefined, base: RoomSettings = { seats: 4, level: "normal", options: DEFAULT_OPTIONS }): RoomSettings {
  const seats = Number.isInteger(s?.seats) && s!.seats! >= 2 && s!.seats! <= 6 ? s!.seats! : base.seats;
  const level = s?.level === "easy" || s?.level === "normal" ? s.level : base.level;
  // Options arrive as a partial patch from the host; merge onto the room's current ones, then clamp.
  const patch = s?.options && typeof s.options === "object" ? s.options : {};
  const options = normalizeOptions({ ...(base.options ?? DEFAULT_OPTIONS), ...patch });
  return { seats, level, options };
}
