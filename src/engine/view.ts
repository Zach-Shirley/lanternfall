import { emptyHand, type GameState, type DevKind } from "./types";

/**
 * The game as one seat may see it: other players' cards become face-down counts,
 * the development deck order, the balanced-dice deck and the RNG state are hidden. `seat` null = spectator.
 * Hidden hands keep their total in `wood` so hand sizes stay visible.
 */
export function viewFor(state: GameState, seat: number | null): GameState {
  const v = structuredClone(state);
  v.rng = 0;
  v.deck = v.deck.map(() => "knight" as DevKind);
  if (v.diceDeck) v.diceDeck = v.diceDeck.map(() => 0);
  if (v.phase === "over") return v;
  v.players.forEach((pl, i) => {
    if (i === seat) return;
    const total = pl.hand.wood + pl.hand.brick + pl.hand.wool + pl.hand.grain + pl.hand.ore;
    pl.hand = { ...emptyHand(), wood: total };
    pl.devCards = pl.devCards.map(() => "knight" as DevKind);
    pl.newDevCards = pl.newDevCards.map(() => "knight" as DevKind);
  });
  return v;
}
