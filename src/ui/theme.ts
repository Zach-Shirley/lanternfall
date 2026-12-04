import type { Resource, Terrain } from "../engine/types";

export const PLAYER_COLORS = ["#ff4d5e", "#f6b73c", "#38d5c9", "#b18cff"];
export const PLAYER_COLOR_NAMES = ["Ember", "Gold", "Tide", "Violet"];

export const RESOURCE_COLOR: Record<Resource, string> = {
  wood: "#46b884",
  stone: "#e86a43",
  silk: "#b996ff",
  grain: "#f2c14e",
  silver: "#a9bddf"
};

/** Top and bottom gradient stops for each terrain tile. */
export const TERRAIN_GRADIENT: Record<Terrain, [string, string]> = {
  wood: ["#2f7a5c", "#123328"],
  stone: ["#c4553a", "#4e1810"],
  silk: ["#8c6cc4", "#2e1f4d"],
  grain: ["#d9a63d", "#5c3c0b"],
  silver: ["#7e8eae", "#252c40"],
  ash: ["#4a3c40", "#161113"]
};
