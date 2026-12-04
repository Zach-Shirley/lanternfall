import type { Resource, Terrain } from "../engine/types";

export const PLAYER_COLORS = ["#d23b2e", "#2f6bd0", "#ee8a1a", "#3f9a3a", "#7a4a24", "#8a4fc4"];
export const PLAYER_COLOR_NAMES = ["Red", "Blue", "Orange", "Green", "Brown", "Purple"];

/** Card and cost-dot colour for each resource. */
export const RESOURCE_COLOR: Record<Resource, string> = {
  wood: "#2f7d32",
  brick: "#b9532b",
  wool: "#94c95a",
  grain: "#e9b931",
  ore: "#848a93"
};

/** Top and bottom fill stops for each terrain tile (kept close: a flat, printed-tile look). */
export const TERRAIN_GRADIENT: Record<Terrain, [string, string]> = {
  wood: ["#3f8f3c", "#2f7430"],
  brick: ["#cf7442", "#b45a2e"],
  wool: ["#a6d466", "#8cbe4e"],
  grain: ["#f2cc55", "#e0b13a"],
  ore: ["#a3a9b1", "#868d96"],
  desert: ["#ecd9a2", "#dcc488"]
};
