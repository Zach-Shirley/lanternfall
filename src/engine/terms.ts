import type { HarborKind, OmenKind, Resource, Terrain } from "./types";

export const RESOURCE_NAME: Record<Resource, string> = {
  wood: "Driftwood",
  stone: "Kilnstone",
  silk: "Mothsilk",
  grain: "Glowgrain",
  silver: "Starsilver"
};

export const TERRAIN_NAME: Record<Terrain, string> = {
  wood: "Driftwood Shore",
  stone: "Kiln Cliffs",
  silk: "Moth Meadows",
  grain: "Glowgrain Terraces",
  silver: "Starsilver Peaks",
  ash: "Ashflat"
};

export const OMEN_NAME: Record<OmenKind, string> = {
  warden: "Warden",
  lamplighter: "Lamplighter",
  crew: "Causeway Crew",
  windfall: "Windfall",
  tithe: "Tithe"
};

export const OMEN_TEXT: Record<OmenKind, string> = {
  warden: "Move the Fog and steal one card. Three Wardens can claim the Night Watch.",
  lamplighter: "Worth 1 Glow. Kept hidden until the game ends.",
  crew: "Build 2 Causeways for free.",
  windfall: "Take any 2 resources from the bank.",
  tithe: "Name a resource. Every other player gives you all of theirs."
};

export function harborLabel(kind: HarborKind): string {
  return kind === "any" ? "3:1" : `2:1 ${RESOURCE_NAME[kind]}`;
}
