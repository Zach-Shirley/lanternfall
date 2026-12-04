import type { HarborKind, DevKind, Resource, Terrain } from "./types";

export const RESOURCE_NAME: Record<Resource, string> = {
  wood: "Wood",
  brick: "Brick",
  wool: "Wool",
  grain: "Grain",
  ore: "Ore"
};

export const TERRAIN_NAME: Record<Terrain, string> = {
  wood: "Forest",
  brick: "Hills",
  wool: "Pasture",
  grain: "Fields",
  ore: "Mountains",
  desert: "Desert"
};

export const DEV_NAME: Record<DevKind, string> = {
  knight: "Knight",
  victoryPoint: "Victory Point",
  roadBuilding: "Road Building",
  yearOfPlenty: "Year of Plenty",
  monopoly: "Monopoly"
};

export const DEV_TEXT: Record<DevKind, string> = {
  knight: "Move the robber and steal one card. Three Knights can claim the Largest Army.",
  victoryPoint: "Worth 1 victory point. Kept hidden until the game ends.",
  roadBuilding: "Build 2 Roads for free.",
  yearOfPlenty: "Take any 2 resources from the bank.",
  monopoly: "Name a resource. Every other player gives you all of theirs."
};

export function harborLabel(kind: HarborKind): string {
  return kind === "any" ? "3:1" : `2:1 ${RESOURCE_NAME[kind]}`;
}
