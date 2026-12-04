import { emptyHand, type GameState, type OmenKind } from "./types";

/**
 * The game as one seat may see it: other players' cards become face-down counts,
 * the Omen deck order and the RNG state are hidden. `seat` null = spectator.
 * Hidden hands keep their total in `wood` so hand sizes stay visible.
 */
export function viewFor(state: GameState, seat: number | null): GameState {
  const v = structuredClone(state);
  v.rng = 0;
  v.deck = v.deck.map(() => "warden" as OmenKind);
  if (v.phase === "over") return v;
  v.players.forEach((pl, i) => {
    if (i === seat) return;
    const total = pl.hand.wood + pl.hand.stone + pl.hand.silk + pl.hand.grain + pl.hand.silver;
    pl.hand = { ...emptyHand(), wood: total };
    pl.omens = pl.omens.map(() => "warden" as OmenKind);
    pl.newOmens = pl.newOmens.map(() => "warden" as OmenKind);
  });
  return v;
}
