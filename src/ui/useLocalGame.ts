import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { botAction } from "../bots/bot";
import { apply, canAfford, newGame, whoMustAct } from "../engine/game";
import { randomSeed } from "../engine/rng";
import type { Action, GameOptions, GameState } from "../engine/types";
import type { SeatInfo } from "./model";

export interface LocalConfig {
  seats: SeatInfo[];
  /** Bot pace multiplier: 1 normal, 0.4 fast. */
  pace: number;
  options?: GameOptions;
}

interface Saved {
  version: 3;
  state: GameState;
  config: LocalConfig;
}

const SAVE_KEY = "lanternfall.local";

export function savedLocalGame(): Saved | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Saved;
    if (s.version !== 3 || !s.state?.board || s.state.phase === "over") return null;
    return s;
  } catch {
    return null;
  }
}

export function clearLocalGame() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* ignore */
  }
}

/** An offer is waiting on p, who doesn't hold the cards it asks for: the only answer is no. */
function cantAnswer(s: GameState, p: number): boolean {
  return s.phase === "main" && !!s.trade && s.trade.responses[p] === "pending" && !canAfford(s.players[p].hand, s.trade.get);
}

/** Which human must act next (discards and trade answers come before the turn player). */
function humanToAct(s: GameState, seats: SeatInfo[]): number | null {
  const acting = whoMustAct(s).filter((p) => seats[p].kind === "human" && !cantAnswer(s, p));
  if (!acting.length) return null;
  if (s.phase === "main" && s.trade) {
    const responder = acting.find((p) => p !== s.trade!.from && s.trade!.responses[p] === "pending");
    if (responder !== undefined) return responder;
  }
  return acting[0];
}

export function useLocalGame(initial: { config: LocalConfig; state?: GameState }) {
  const [config] = useState(initial.config);
  const [state, setState] = useState<GameState>(() => initial.state ?? newGame({ names: initial.config.seats.map((s) => s.name), seed: randomSeed(), options: initial.config.options }));
  const [error, setError] = useState<string | null>(null);
  const humans = config.seats.map((s, i) => (s.kind === "human" ? i : -1)).filter((i) => i >= 0);
  const [shown, setShown] = useState<number | null>(humans.length === 1 ? humans[0] : null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 3, state, config } satisfies Saved));
    } catch {
      /* storage full or unavailable */
    }
  }, [state, config]);

  const dispatch = useCallback((a: Action) => {
    setState((s) => {
      const r = apply(s, a);
      if (!r.ok) {
        setError(r.error);
        return s;
      }
      setError(null);
      return r.state;
    });
  }, []);

  // Bots act one at a time with a short pause so moves can be followed.
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (state.phase === "over") return;
    for (const p of whoMustAct(state)) {
      const seat = config.seats[p];
      // Humans are asked for themselves, except that an offer they can't meet is declined for them after a look at it.
      const pass = seat.kind === "human" && cantAnswer(state, p);
      if (seat.kind !== "bot" && !pass) continue;
      const a: Action | null = pass ? { type: "respondTrade", player: p, accept: false } : botAction(state, p, seat.level ?? "normal");
      if (!a) continue;
      const base = pass ? 1400 : state.phase === "setup" ? 650 : a.type === "respondTrade" ? 700 : a.type === "endTurn" ? 500 : a.type === "roll" ? 600 : 750;
      timer.current = setTimeout(() => {
        setState((s) => {
          if (s !== state) return s;
          const r = apply(s, a);
          if (r.ok) return r.state;
          // A bot should never be refused; if it is, end its turn rather than stall.
          console.warn("bot refused", a, r.error);
          const fallback = (s.phase === "main" || s.phase === "extraBuild") && s.current === p ? apply(s, { type: "endTurn", player: p }) : null;
          return fallback?.ok ? fallback.state : s;
        });
      }, base * config.pace);
      return;
    }
  }, [state, config]);

  const acting = humanToAct(state, config.seats);
  // With one human, always show them. With several, show whoever must act (after a hand-over screen).
  const me = humans.length === 1 ? humans[0] : acting ?? shown;
  const needHandoff = humans.length > 1 && acting !== null && acting !== shown;

  return {
    state,
    seats: config.seats,
    me: needHandoff ? null : me,
    handoffTo: needHandoff ? acting : null,
    confirmHandoff: () => setShown(acting),
    dispatch,
    error,
    clearError: () => setError(null),
    config,
    humans: useMemo(() => humans, [humans.join(",")]) // eslint-disable-line react-hooks/exhaustive-deps
  };
}
