import type { BotLevel } from "../bots/bot";

export type SeatKind = "human" | "bot" | "remote";

export interface SeatInfo {
  name: string;
  kind: SeatKind;
  level?: BotLevel;
  /** Online only: whether the player is connected. */
  connected?: boolean;
}
