import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  canAfford,
  hiddenVictoryPoints,
  legalCitySpots,
  legalSettlementSpots,
  legalRoadSpots,
  publicVictoryPoints,
  optionsOf,
  robberTiles,
  stealTargets,
  tradeRatio,
  victoryPoints
} from "../engine/game";
import { DEV_NAME, DEV_TEXT, RESOURCE_NAME } from "../engine/terms";
import { COSTS, RESOURCES, emptyHand, handSize, type Action, type GameState, type Hand, type DevKind, type Resource } from "../engine/types";
import { Board, type Highlights } from "./Board";
import type { SeatInfo } from "./model";
import { Cost, Die, HandPicker, HandSummary, ResIcon, Toast, optionsSummary } from "./parts";
import { isMuted, setMuted, sfx } from "./sound";
import { PLAYER_COLORS } from "./theme";

type BuildMode = "road" | "settlement" | "city" | null;
export interface Selection {
  kind: "vertex" | "edge" | "tile";
  id: number;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function useCoarsePointer(): boolean {
  const query = "(pointer: coarse)";
  const [coarse, setCoarse] = useState(() => typeof window !== "undefined" && window.matchMedia?.(query).matches);
  useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return;
    const on = () => setCoarse(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return !!coarse;
}
type Modal = null | "trade" | "yearOfPlenty" | "monopoly" | "rules" | "log";

interface Props {
  state: GameState;
  seats: SeatInfo[];
  /** The seat whose cards are shown and who controls the UI (null = watching). */
  me: number | null;
  dispatch: (a: Action) => void;
  onExit: () => void;
  onNewGame?: () => void;
  banner?: ReactNode;
}

function cardCount(state: GameState, p: number): number {
  return handSize(state.players[p].hand);
}

export function statusText(state: GameState, seats: SeatInfo[], me: number | null): string {
  const name = (p: number) => (p === me ? "You" : seats[p]?.name ?? `Player ${p + 1}`);
  const cur = state.current;
  const mine = cur === me;
  switch (state.phase) {
    case "over":
      return state.winner === me ? "You win!" : `${name(state.winner!)} wins.`;
    case "setup": {
      const p = state.setup.order[state.setup.pos];
      const round = state.setup.pos < state.playerCount ? "first" : "second";
      if (p === me) return state.setup.step === "settlement" ? `Place your ${round} Settlement on a highlighted corner` : "Lay a Road from that Settlement";
      return `${name(p)} is placing their ${round} Settlement…`;
    }
    case "roll":
      return mine ? (state.players[cur].devCards.includes("knight") && !state.devPlayedThisTurn ? "Roll the dice, or play a Knight first" : "Roll the dice") : `${name(cur)} is about to roll`;
    case "discard": {
      if (me !== null && state.pendingDiscard[me] > 0) return `Too many cards: discard ${plural(state.pendingDiscard[me], "card")}`;
      const waiting = state.pendingDiscard.map((n, i) => (n > 0 ? name(i) : null)).filter(Boolean);
      return `Waiting for ${waiting.join(", ")} to discard cards`;
    }
    case "robber":
      return mine ? "Move the robber to a new tile" : `${name(cur)} is moving the robber`;
    case "roadBuilding":
      return mine ? `Lay ${state.freeRoadsLeft} free Road${state.freeRoadsLeft === 1 ? "" : "s"}` : `${name(cur)} is placing free Roads`;
    case "extraBuild":
      return mine ? "Extra building: build or buy a card before the next turn, then tap Done" : `${name(cur)} may build before the next turn`;
    case "main":
      if (state.trade && me !== null && state.trade.from !== me && state.trade.responses[me] === "pending") return `${name(state.trade.from)} offers a trade`;
      return mine ? "Build, trade, or end your turn" : `${name(cur)}'s turn`;
  }
}

export function Table({ state, seats, me, dispatch, onExit, onNewGame, banner }: Props) {
  const [mode, setMode] = useState<BuildMode>(null);
  const touch = useCoarsePointer();
  const [modal, setModal] = useState<Modal>(null);
  const [victimPick, setVictimPick] = useState<{ tile: number; targets: number[] } | null>(null);
  const [muted, setMutedState] = useState(isMuted());
  const [rolling, setRolling] = useState(false);

  const myTurn = me !== null && (state.phase === "setup" ? state.setup.order[state.setup.pos] : state.current) === me;
  const meP = me !== null ? state.players[me] : null;

  // Reset transient UI when the phase or turn moves on.
  useEffect(() => {
    setMode(null);
    setVictimPick(null);
  }, [state.phase, state.current]);
  useEffect(() => {
    if (state.phase !== "main" && (modal === "trade" || modal === "yearOfPlenty" || modal === "monopoly")) setModal(null);
  }, [state.phase, modal]);

  // Sounds keyed off state changes.
  const prev = useRef<GameState | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = state;
    if (!p || p.seq === state.seq) return;
    if (state.dice && (!p.dice || p.turn !== state.turn || p.dice !== state.dice) && p.phase === "roll") {
      sfx.dice();
      setRolling(true);
      setTimeout(() => setRolling(false), 450);
      if (state.dice[0] + state.dice[1] === 7) setTimeout(() => sfx.robber(), 300);
      else if (me !== null && state.lastProduction && handSize(state.lastProduction.gains[me]) > 0) setTimeout(() => sfx.gain(), 350);
    }
    const builtCount = (s: GameState) => s.buildings.filter(Boolean).length + s.buildings.filter((b) => b?.kind === "city").length;
    if (builtCount(state) > builtCount(p)) sfx.light();
    else if (state.roads.filter((r) => r !== null).length > p.roads.filter((r) => r !== null).length) sfx.build();
    if (p.current !== state.current && state.current === me && (state.phase === "roll" || state.phase === "extraBuild")) sfx.turn();
    if (state.phase === "over" && p.phase !== "over") sfx.win();
  }, [state, me]);

  const highlights: Highlights = useMemo(() => {
    if (me === null) return {};
    const s = state;
    if (s.phase === "setup" && s.setup.order[s.setup.pos] === me) {
      return s.setup.step === "settlement" ? { vertices: legalSettlementSpots(s, me) } : { edges: legalRoadSpots(s, me) };
    }
    if (!myTurn) return {};
    if (s.phase === "roadBuilding") return { edges: legalRoadSpots(s, me) };
    if (s.phase === "robber") return { tiles: robberTiles(s, me) };
    if (s.phase === "main" || s.phase === "extraBuild") {
      if (mode === "road") return { edges: legalRoadSpots(s, me) };
      if (mode === "settlement") return { vertices: legalSettlementSpots(s, me) };
      if (mode === "city") return { vertices: legalCitySpots(s, me) };
    }
    return {};
  }, [state, me, myTurn, mode]);

  const hitTiles = useMemo(() => {
    if (!state.dice || state.phase === "setup") return [];
    const roll = state.dice[0] + state.dice[1];
    if (roll === 7) return [];
    return state.board.tiles.filter((t) => t.number === roll && t.id !== state.robberTile).map((t) => t.id);
  }, [state.dice, state.board, state.robberTile, state.phase]);

  // On a phone the board can be scrolled out of view (Dev cards sit below it): bring it back when a spot must be picked.
  const boardRef = useRef<HTMLElement | null>(null);
  const placing = !!mode || (myTurn && (state.phase === "robber" || state.phase === "roadBuilding"));
  useEffect(() => {
    if (!placing || !boardRef.current || !window.matchMedia("(max-width: 960px)").matches) return;
    const r = boardRef.current.getBoundingClientRect();
    if (r.top < 0 || r.top > window.innerHeight * 0.4) boardRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [placing]);

  // On touch screens a tap selects a spot and a second tap (or Place) confirms, so a mis-tap costs nothing.
  const [pending, setPending] = useState<Selection | null>(null);
  useEffect(() => setPending(null), [state.seq, mode]);
  const confirmPending = () => {
    if (!pending) return;
    const { kind, id } = pending;
    setPending(null);
    if (kind === "vertex") doVertex(id);
    else if (kind === "edge") doEdge(id);
    else doTile(id);
  };
  const select = (sel: Selection) => {
    if (!touch) return sel.kind === "vertex" ? doVertex(sel.id) : sel.kind === "edge" ? doEdge(sel.id) : doTile(sel.id);
    if (pending && pending.kind === sel.kind && pending.id === sel.id) confirmPending();
    else setPending(sel);
  };
  const onVertex = (v: number) => select({ kind: "vertex", id: v });
  const onEdge = (e: number) => select({ kind: "edge", id: e });
  const onTile = (t: number) => select({ kind: "tile", id: t });
  const pendingLabel = !pending
    ? ""
    : pending.kind === "tile"
      ? "Move the robber here?"
      : pending.kind === "edge"
        ? "Lay a Road here?"
        : state.phase === "setup" || mode === "settlement"
          ? "Build a settlement here?"
          : "Upgrade to a City here?";
  // Keep the confirm card on the half of the board away from the picked spot.
  const pendingY = !pending
    ? 0
    : pending.kind === "vertex"
      ? state.board.vertices[pending.id].y
      : pending.kind === "edge"
        ? (state.board.vertices[state.board.edges[pending.id].a].y + state.board.vertices[state.board.edges[pending.id].b].y) / 2
        : state.board.tiles[pending.id].y;

  const doVertex = (v: number) => {
    if (me === null) return;
    if (state.phase === "setup") dispatch({ type: "build", player: me, kind: "settlement", at: v });
    else if (mode === "settlement" || mode === "city") {
      dispatch({ type: "build", player: me, kind: mode, at: v });
      setMode(null);
    }
  };
  const doEdge = (e: number) => {
    if (me === null) return;
    dispatch({ type: "build", player: me, kind: "road", at: e });
    if (state.phase === "main" || state.phase === "extraBuild") setMode(null);
  };
  const doTile = (t: number) => {
    if (me === null) return;
    const targets = stealTargets(state, t, me);
    if (targets.length <= 1) dispatch({ type: "moveRobber", player: me, tile: t, victim: targets[0] ?? null });
    else setVictimPick({ tile: t, targets });
  };

  const buildPhase = state.phase === "main" || state.phase === "extraBuild";
  const canBuild = (kind: "road" | "settlement" | "city") => {
    if (!myTurn || !buildPhase || !meP || me === null) return false;
    if (!canAfford(meP.hand, COSTS[kind])) return false;
    if (kind === "road") return meP.roadsLeft > 0 && legalRoadSpots(state, me).length > 0;
    if (kind === "settlement") return meP.settlementsLeft > 0 && legalSettlementSpots(state, me).length > 0;
    return meP.citiesLeft > 0 && legalCitySpots(state, me).length > 0;
  };

  const playable = (o: DevKind) => {
    if (!myTurn || state.devPlayedThisTurn || o === "victoryPoint") return false;
    if (o === "knight") return state.phase === "roll" || state.phase === "main";
    return state.phase === "main";
  };
  const playDev = (o: DevKind) => {
    if (me === null || !playable(o)) return;
    if (o === "yearOfPlenty") setModal("yearOfPlenty");
    else if (o === "monopoly") setModal("monopoly");
    else if (o === "knight" || o === "roadBuilding") dispatch({ type: "playDev", player: me, dev: o });
  };

  const roll = () => me !== null && dispatch({ type: "roll", player: me });

  // An offer everyone declines closes by itself: say so, or it just vanishes.
  const [notice, setNotice] = useState<string | null>(null);
  const hadOffer = useRef(false);
  const agreedWith = useRef<string | null>(null);
  useEffect(() => {
    if (hadOffer.current && !state.trade && state.log.at(-1)?.text.startsWith("Nobody takes")) setNotice("Nobody took your offer");
    if (agreedWith.current && !state.trade && !/ trades /.test(state.log.at(-1)?.text ?? "")) setNotice(`${agreedWith.current} called off the trade`);
    hadOffer.current = !!state.trade && state.trade.from === me;
    agreedWith.current = state.trade && me !== null && state.trade.responses[me] === "accept" ? state.players[state.trade.from].name : null;
  }, [state, me]);

  const status = statusText(state, seats, me);
  const dice = state.dice;
  // The big roll number pops only for a roll made while watching, not when a saved game opens.
  const diceKey = dice ? `${state.turn}-${dice[0]}-${dice[1]}` : "";
  const openedWith = useRef(diceKey);
  const newRoll = !!dice && state.phase !== "setup" && diceKey !== openedWith.current;
  // Sparks and the pop belong to the mdevt of the roll; a Settlement built a second later gets no spark.
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (!newRoll) return;
    setFresh(true);
    const t = setTimeout(() => setFresh(false), 1700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diceKey]);
  const showRollPop = newRoll && fresh;
  const mustDiscard = me !== null && state.phase === "discard" && state.pendingDiscard[me] > 0;
  const mustRespond = me !== null && state.phase === "main" && state.trade && state.trade.from !== me && state.trade.responses[me] === "pending";

  return (
    <div className="table">
      <header className="topbar">
        <button className="ghost-btn" onClick={onExit} aria-label="Back to menu">
          ‹ Menu
        </button>
        <div className="wordmark small">
          Hex <span>Settlers</span>
        </div>
        <div className="topbar-right">
          {banner}
          <button className="ghost-btn" onClick={() => setModal("log")}>
            Log
          </button>
          <button className="ghost-btn" onClick={() => setModal("rules")}>
            Rules
          </button>
          <button
            className="ghost-btn"
            onClick={() => {
              setMuted(!muted);
              setMutedState(!muted);
            }}
            aria-label={muted ? "Unmute" : "Mute"}
          >
            {muted ? "Sound off" : "Sound on"}
          </button>
        </div>
      </header>

      <main className="play">
        <section className="board-wrap" ref={boardRef}>
          <div className={`status ${myTurn || mustDiscard || mustRespond ? "status-you" : ""}`} style={{ ["--pc" as string]: PLAYER_COLORS[state.phase === "setup" ? state.setup.order[state.setup.pos] : state.current] }}>
            <span className="status-dot" />
            {status}
          </div>
          <Board
            state={state}
            highlights={highlights}
            hitTiles={hitTiles}
            hitKey={state.turn}
            sparks={fresh}
            onVertex={onVertex}
            onEdge={onEdge}
            onTile={onTile}
            selected={pending}
            touch={touch}
          />
          {pending && (
            <div className={`float-card confirm ${pendingY < 0 ? "at-bottom" : "at-top"}`}>
              <div className="fc-title">{pendingLabel}</div>
              <div className="turn-row">
                <button className="secondary-btn" onClick={() => setPending(null)}>
                  Cancel
                </button>
                <button className="primary-btn" onClick={confirmPending}>
                  Place
                </button>
              </div>
            </div>
          )}
          {showRollPop && dice && state.phase !== "over" && (
            <div key={diceKey} className={`roll-pop ${dice[0] + dice[1] === 7 ? "seven" : ""}`} aria-hidden>
              <span>{dice[0] + dice[1]}</span>
              {dice[0] + dice[1] === 7 && <small>Move the robber</small>}
            </div>
          )}
          {state.trade && <OfferPanel state={state} seats={seats} me={me} dispatch={dispatch} />}
          {victimPick && me !== null && (
            <div className="float-card victim">
              <div className="fc-title">Steal from…</div>
              <div className="victim-row">
                {victimPick.targets.map((p) => (
                  <button key={p} className="victim-btn" style={{ ["--pc" as string]: PLAYER_COLORS[p] }} onClick={() => dispatch({ type: "moveRobber", player: me, tile: victimPick.tile, victim: p })}>
                    <span className="seat-dot" />
                    {seats[p].name}
                    <span className="muted">{plural(cardCount(state, p), "card")}</span>
                  </button>
                ))}
              </div>
              <button className="ghost-btn" onClick={() => setVictimPick(null)}>
                Pick another tile
              </button>
            </div>
          )}

          {meP && me !== null && (
            <div className="hand-bar">
              <div className="hand-cards">
                {RESOURCES.map((r) => (
                  <div key={r} className={`res-card ${meP.hand[r] ? "" : "empty"}`} title={RESOURCE_NAME[r]}>
                    <ResIcon r={r} size={40} />
                    <div className="res-meta">
                      <span className="res-count">{meP.hand[r]}</span>
                      <span className="res-name">{RESOURCE_NAME[r]}</span>
                    </div>
                  </div>
                ))}
              </div>
              {(meP.devCards.length > 0 || meP.newDevCards.length > 0) && (
                <div className="dev-cards">
                  {meP.devCards.map((o, i) => (
                    <button key={`o${i}`} className={`dev-card ${playable(o) ? "playable" : ""} dev-${o}`} onClick={() => playDev(o)} title={DEV_TEXT[o]} disabled={!playable(o)}>
                      <span className="dev-name">{DEV_NAME[o]}</span>
                      <span className="dev-text">{DEV_TEXT[o]}</span>
                    </button>
                  ))}
                  {meP.newDevCards.map((o, i) => (
                    <div key={`n${i}`} className={`dev-card new dev-${o}`} title={`${DEV_TEXT[o]} (new: playable next turn)`}>
                      <span className="dev-name">{DEV_NAME[o]}</span>
                      <span className="dev-text">{o === "victoryPoint" ? DEV_TEXT[o] : "New: playable next turn"}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        <aside className="side">
          <div className={`players ${state.playerCount >= 5 ? "compact" : ""}`}>
            {state.players.map((pl, p) => {
              const isCur = state.phase === "setup" ? state.setup.order[state.setup.pos] === p : state.current === p;
              const vp = p === me || state.phase === "over" ? victoryPoints(state, p) : publicVictoryPoints(state, p);
              const hidden = p === me ? hiddenVictoryPoints(state, p) : 0;
              const seat = seats[p];
              return (
                <div key={p} className={`player ${isCur ? "current" : ""}`} style={{ ["--pc" as string]: PLAYER_COLORS[p] }}>
                  <div className="player-top">
                    <span className="seat-dot" />
                    <span className="player-name">
                      {p === me ? `${seat.name} (you)` : seat.name}
                      {seat.kind === "bot" && <span className="tag">{seat.level === "easy" ? "Easy bot" : "Bot"}</span>}
                      {seat.kind === "remote" && seat.connected === false && <span className="tag warn">away</span>}
                    </span>
                    <span className="vp" title={hidden ? `${hidden} hidden in Victory Point cards` : "Victory points"}>
                      {vp}
                      <small>VP</small>
                    </span>
                  </div>
                  <div className="player-stats">
                    <span title="Resource cards">{plural(cardCount(state, p), "card")}</span>
                    <span title="Development cards held">{plural(pl.devCards.length + pl.newDevCards.length, "dev card")}</span>
                    <span title="Longest continuous Road">road {state.roadLengths[p]}</span>
                    <span title="Knights played">{plural(pl.knightsPlayed, "knight")}</span>
                  </div>
                  <div className="badges">
                    {state.longestRoad === p && <span className="badge">Longest Road +2</span>}
                    {state.largestArmy === p && <span className="badge">Largest Army +2</span>}
                    {hidden > 0 && <span className="badge dim">+{hidden} hidden</span>}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="actions">
            {mustRespond && (
              <button className="offer-chip wide" onClick={() => document.getElementById("offer-panel")?.scrollIntoView({ behavior: "smooth", block: "center" })}>
                {seats[state.trade!.from].name} offers a trade: tap to answer
              </button>
            )}
            <div className="dice-row">
              {dice ? (
                <>
                  <Die value={dice[0]} rolling={rolling} red={dice[0] + dice[1] === 7} />
                  <Die value={dice[1]} rolling={rolling} red={dice[0] + dice[1] === 7} />
                  <span className="dice-sum">{dice[0] + dice[1]}</span>
                </>
              ) : (
                <span className="muted">{state.phase === "setup" ? "Setup" : "Dice not rolled"}</span>
              )}
              {myTurn && state.phase === "roll" && (
                <button className="primary-btn roll-btn" onClick={roll}>
                  Roll
                </button>
              )}
            </div>

            {myTurn && state.phase === "roadBuilding" && (
              <button className="secondary-btn wide" onClick={() => me !== null && dispatch({ type: "endRoadBuilding", player: me })}>
                Stop building
              </button>
            )}

            <div className="build-grid">
              {(
                [
                  ["road", "Road", COSTS.road],
                  ["settlement", "Settlement", COSTS.settlement],
                  ["city", "City", COSTS.city]
                ] as const
              ).map(([kind, label, cost]) => (
                <button
                  key={kind}
                  className={`build-btn ${mode === kind ? "active" : ""}`}
                  disabled={!canBuild(kind)}
                  onClick={() => setMode(mode === kind ? null : kind)}
                >
                  <span className="build-label">{label}</span>
                  <Cost cost={cost} />
                </button>
              ))}
              <button
                className="build-btn"
                disabled={!myTurn || !buildPhase || !meP || !canAfford(meP.hand, COSTS.dev) || state.deck.length === 0}
                onClick={() => me !== null && dispatch({ type: "buyDev", player: me })}
              >
                <span className="build-label">Dev card ({state.deck.length})</span>
                <Cost cost={COSTS.dev} />
              </button>
            </div>
            <div className="turn-row">
              <button className="secondary-btn" disabled={!myTurn || state.phase !== "main" || !!state.trade} onClick={() => setModal("trade")}>
                Trade
              </button>
              <button className="primary-btn" disabled={!myTurn || !buildPhase} onClick={() => me !== null && dispatch({ type: "endTurn", player: me })}>
                {state.phase === "extraBuild" ? "Done" : "End turn"}
              </button>
            </div>
            {mode && <div className="hint">Tap a highlighted spot on the board. Tap the button again to cancel.</div>}
          </div>

          <div className="log">
            <button className="log-more" onClick={() => setModal("log")}>
              Full log ({state.log.length})
            </button>
            {[...state.log].reverse().slice(0, 40).map((entry, i) => (
              <div key={state.log.length - i} className="log-line" style={{ ["--pc" as string]: entry.player !== null ? PLAYER_COLORS[entry.player] : "#8a7a80" }}>
                {entry.text}
              </div>
            ))}
          </div>
          {optionsSummary(state.options) && <div className="game-options muted">{optionsSummary(state.options)}</div>}
          <div className="bank muted">
            Bank:{" "}
            {RESOURCES.map((r) => (
              <span key={r} className="bank-item" title={RESOURCE_NAME[r]}>
                <ResIcon r={r} size={14} /> {state.bank[r]}
              </span>
            ))}
          </div>
        </aside>
      </main>

      {mustDiscard && me !== null && <DiscardModal state={state} me={me} dispatch={dispatch} />}
      {modal === "trade" && me !== null && <TradeModal state={state} me={me} dispatch={dispatch} onClose={() => setModal(null)} />}
      {(modal === "yearOfPlenty" || modal === "monopoly") && me !== null && (
        <DevModal kind={modal} state={state} me={me} dispatch={dispatch} onClose={() => setModal(null)} />
      )}
      {modal === "rules" && <RulesModal onClose={() => setModal(null)} vpToWin={optionsOf(state).vpToWin} />}
      {state.phase === "over" && modal !== "log" && (
        <GameOver state={state} seats={seats} me={me} onExit={onExit} onNewGame={onNewGame} onLog={() => setModal("log")} />
      )}
      {notice && <Toast message={notice} onClose={() => setNotice(null)} />}
      {modal === "log" && <LogModal state={state} seats={seats} onClose={() => setModal(null)} />}
    </div>
  );
}

function OfferPanel({ state, seats, me, dispatch }: { state: GameState; seats: SeatInfo[]; me: number | null; dispatch: (a: Action) => void }) {
  const t = state.trade!;
  const mine = t.from === me;
  return (
    <div id="offer-panel" className="offer" style={{ ["--pc" as string]: PLAYER_COLORS[t.from] }}>
      <div className="offer-title">{mine ? "Your offer" : `${seats[t.from].name} offers`}</div>
      <div className="offer-body">
        <div>
          <span className="muted">{mine ? "You give" : me !== null ? "You get" : "Gives"}</span> <HandSummary hand={t.give} />
        </div>
        <div>
          <span className="muted">{mine ? "You get" : me !== null ? "You give" : "Wants"}</span> <HandSummary hand={t.get} />
        </div>
      </div>
      <div className="offer-responses">
        {t.responses.map((r, p) =>
          r === "self" ? null : (
            <div key={p} className={`resp resp-${r}`} style={{ ["--pc" as string]: PLAYER_COLORS[p] }}>
              <span className="seat-dot" />
              {p === me ? "You" : seats[p].name}: {r === "pending" ? (p === me ? "your answer?" : "thinking…") : r === "accept" ? "accept" + (p === me ? "" : "s") : "decline" + (p === me ? "" : "s")}
              {mine && r === "accept" && me !== null && (
                <button className="mini-btn" onClick={() => dispatch({ type: "acceptOffer", player: me, partner: p })}>
                  Trade
                </button>
              )}
            </div>
          )
        )}
      </div>
      {mine && me !== null && (
        <button className="ghost-btn" onClick={() => dispatch({ type: "cancelTrade", player: me })}>
          Withdraw offer
        </button>
      )}
      {!mine && me !== null && t.responses[me] === "pending" && !canAfford(state.players[me].hand, t.get) && (
        <div className="muted small-note">You don't have the cards they want, so you'll pass on this one.</div>
      )}
      {!mine && me !== null && t.responses[me] === "pending" && (
        <div className="turn-row">
          <button className="secondary-btn" onClick={() => dispatch({ type: "respondTrade", player: me, accept: false })}>
            Decline
          </button>
          <button className="primary-btn" disabled={!canAfford(state.players[me].hand, t.get)} onClick={() => dispatch({ type: "respondTrade", player: me, accept: true })}>
            Accept
          </button>
        </div>
      )}
    </div>
  );
}

function ModalShell({ title, children, onClose, wide, behind }: { title: string; children: ReactNode; onClose?: () => void; wide?: boolean; behind?: ReactNode }) {
  return (
    <div className="modal-back" onClick={onClose}>
      {behind}
      <div className={`modal ${wide ? "wide" : ""}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          {onClose && (
            <button className="ghost-btn" onClick={onClose} aria-label="Close">
              ✕
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

function DiscardModal({ state, me, dispatch }: { state: GameState; me: number; dispatch: (a: Action) => void }) {
  const need = state.pendingDiscard[me];
  const [pick, setPick] = useState<Hand>(emptyHand());
  const hand = state.players[me].hand;
  return (
    <ModalShell title={`Discard ${plural(need, "card")}`}>
      <p className="muted">A 7 was rolled and you hold more than 7 cards. Choose half to give back to the bank.</p>
      <HandPicker value={pick} onChange={(h) => handSize(h) <= need && setPick(h)} max={hand} />
      <button className="primary-btn wide" disabled={handSize(pick) !== need} onClick={() => dispatch({ type: "discard", player: me, cards: pick })}>
        Discard {handSize(pick)} / {need}
      </button>
    </ModalShell>
  );
}

function TradeModal({ state, me, dispatch, onClose }: { state: GameState; me: number; dispatch: (a: Action) => void; onClose: () => void }) {
  const [tab, setTab] = useState<"players" | "bank">("players");
  const [give, setGive] = useState<Hand>(emptyHand());
  const [get, setGet] = useState<Hand>(emptyHand());
  const [bankGive, setBankGive] = useState<Resource | null>(null);
  const hand = state.players[me].hand;
  const overlap = RESOURCES.some((r) => give[r] > 0 && get[r] > 0);
  const valid = handSize(give) > 0 && handSize(get) > 0 && !overlap;
  return (
    <ModalShell title="Trade" onClose={onClose} wide>
      <div className="tabs">
        <button className={tab === "players" ? "tab active" : "tab"} onClick={() => setTab("players")}>
          With players
        </button>
        <button className={tab === "bank" ? "tab active" : "tab"} onClick={() => setTab("bank")}>
          With the bank
        </button>
      </div>
      {tab === "players" ? (
        <>
          <HandPicker label="You give" value={give} onChange={setGive} max={hand} />
          <HandPicker label="You want" value={get} onChange={setGet} />
          {overlap && <p className="warn-text">You can't give and ask for the same resource.</p>}
          <button
            className="primary-btn wide"
            disabled={!valid}
            onClick={() => {
              dispatch({ type: "offerTrade", player: me, give, get });
              onClose();
            }}
          >
            Offer to everyone
          </button>
        </>
      ) : (
        <>
          <div className="picker-label">Give (your rate shown)</div>
          {RESOURCES.every((r) => hand[r] < tradeRatio(state, me, r)) && (
            <p className="muted small-note">You need 4 of one resource to trade with the bank (fewer at a harbor).</p>
          )}
          <div className="bank-row">
            {RESOURCES.map((r) => {
              const ratio = tradeRatio(state, me, r);
              return (
                <button key={r} className={`bank-card ${bankGive === r ? "active" : ""}`} disabled={hand[r] < ratio} onClick={() => setBankGive(r)}>
                  <ResIcon r={r} size={34} />
                  <span>
                    {ratio}:1
                  </span>
                </button>
              );
            })}
          </div>
          <div className="picker-label">Get 1</div>
          <div className="bank-row">
            {RESOURCES.map((r) => (
              <button
                key={r}
                className="bank-card"
                disabled={!bankGive || bankGive === r || state.bank[r] === 0 || hand[bankGive] < tradeRatio(state, me, bankGive)}
                onClick={() => {
                  if (!bankGive) return;
                  dispatch({ type: "bankTrade", player: me, give: bankGive, get: r });
                  if (hand[bankGive] - tradeRatio(state, me, bankGive) < tradeRatio(state, me, bankGive)) setBankGive(null);
                }}
              >
                <ResIcon r={r} size={34} />
                <span>{RESOURCE_NAME[r]}</span>
              </button>
            ))}
          </div>
          <p className="muted">Harbors improve your rate: 3:1 for any resource, or 2:1 for one resource.</p>
        </>
      )}
    </ModalShell>
  );
}

function DevModal({ kind, state, me, dispatch, onClose }: { kind: "yearOfPlenty" | "monopoly"; state: GameState; me: number; dispatch: (a: Action) => void; onClose: () => void }) {
  const [pick, setPick] = useState<Hand>(emptyHand());
  const count = kind === "yearOfPlenty" ? 2 : 1;
  const resources = RESOURCES.flatMap((r) => Array<Resource>(pick[r]).fill(r));
  return (
    <ModalShell title={kind === "yearOfPlenty" ? "Year of Plenty: take 2" : "Monopoly: name a resource"} onClose={onClose}>
      <p className="muted">{DEV_TEXT[kind]}</p>
      <HandPicker value={pick} onChange={(h) => handSize(h) <= count && setPick(h)} max={kind === "yearOfPlenty" ? state.bank : undefined} />
      <button
        className="primary-btn wide"
        disabled={handSize(pick) !== count}
        onClick={() => {
          dispatch({ type: "playDev", player: me, dev: kind, resources });
          onClose();
        }}
      >
        Play {DEV_NAME[kind]}
      </button>
    </ModalShell>
  );
}

function GameOver({
  state,
  seats,
  me,
  onExit,
  onNewGame,
  onLog
}: {
  state: GameState;
  seats: SeatInfo[];
  me: number | null;
  onExit: () => void;
  onNewGame?: () => void;
  onLog: () => void;
}) {
  const [tab, setTab] = useState<"results" | "stats">("results");
  const ranking = state.players.map((_, p) => p).sort((a, b) => victoryPoints(state, b) - victoryPoints(state, a));
  const w = state.winner!;
  const colors = [...PLAYER_COLORS.slice(0, state.playerCount), "#f7ecd2", "#e9b931"];
  const sky = (
    <div className="sky" aria-hidden>
      {Array.from({ length: 48 }, (_, i) => (
        <span
          key={i}
          className="confetti"
          style={{
            left: `${(i * 37 + 11) % 100}%`,
            animationDelay: `${(i * 0.29) % 4.5}s`,
            animationDuration: `${4.5 + ((i * 1.3) % 3)}s`,
            background: i % 4 === 0 ? PLAYER_COLORS[w] : colors[i % colors.length],
            ["--s" as string]: `${0.7 + ((i * 0.37) % 0.7)}`,
            ["--drift" as string]: `${((i * 53) % 80) - 40}px`
          }}
        />
      ))}
    </div>
  );
  return (
    <ModalShell title={w === me ? "You win" : `${seats[w].name} wins`} behind={sky} wide>
      <div className="tabs">
        <button className={`tab ${tab === "results" ? "active" : ""}`} onClick={() => setTab("results")}>
          Results
        </button>
        <button className={`tab ${tab === "stats" ? "active" : ""}`} onClick={() => setTab("stats")}>
          Stats
        </button>
      </div>
      {tab === "stats" ? (
        <GameStatsView state={state} seats={seats} order={ranking} />
      ) : (
      <div className="final">
        {ranking.map((p) => (
          <div key={p} className={`final-row ${p === w ? "winner" : ""}`} style={{ ["--pc" as string]: PLAYER_COLORS[p] }}>
            <span className="seat-dot" />
            <span className="final-name">
              <b>{seats[p].name}</b>
              <small>
                {[
                  hiddenVictoryPoints(state, p) ? `${hiddenVictoryPoints(state, p)} from Victory Point cards` : "",
                  state.longestRoad === p ? "Longest Road" : "",
                  state.largestArmy === p ? "Largest Army" : ""
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </span>
            <span className="vp">
              {victoryPoints(state, p)}
              <small>VP</small>
            </span>
          </div>
        ))}
      </div>
      )}
      {!onNewGame && seats.some((x) => x.kind === "remote") && <p className="muted small-note">The host can start another game.</p>}
      <div className="turn-row">
        <button className="secondary-btn" onClick={onExit}>
          Menu
        </button>
        <button className="secondary-btn" onClick={onLog}>
          Game log
        </button>
        {onNewGame && (
          <button className="primary-btn" onClick={onNewGame}>
            Play again
          </button>
        )}
      </div>
    </ModalShell>
  );
}

export function RulesModal({ onClose, vpToWin = 10 }: { onClose: () => void; vpToWin?: number }) {
  return (
    <ModalShell title="How to play" onClose={onClose} wide>
      <div className="rules">
        <p>
          <b>Goal:</b> be first to <b>{vpToWin} victory points</b> on your own turn. Settlements are worth 1, Cities 2, the Longest Road and the Largest Army 2 each, and
          each Victory Point card 1.
        </p>
        <p>
          <b>Setup:</b> each player places a Settlement and a Road, then again in reverse order. Your second Settlement pays one card from each tile it
          touches.
        </p>
        <p>
          <b>Each turn:</b> roll two dice. Every tile showing that number pays its resource: 1 card per touching Settlement, 2 per City. Then build, trade
          and end your turn.
        </p>
        <ul>
          <li>
            <b>Road</b> (Wood + Brick): extends your network along an edge.
          </li>
          <li>
            <b>Settlement</b> (Wood + Brick + Wool + Grain): on a corner touching your Road, with no building on any neighbouring corner.
          </li>
          <li>
            <b>City</b> (2 Grain + 3 Ore): upgrades one of your Settlements.
          </li>
          <li>
            <b>Development card</b> (Wool + Grain + Ore): a random card. Play one per turn, not on the turn you drew it.
          </li>
        </ul>
        <p>
          <b>A roll of 7</b> brings the robber: anyone with more than 7 cards discards half, then the roller moves the robber to a new tile. That tile stops
          paying, and the roller steals a card from someone with a building on it. A <b>Knight</b> card moves the robber too, even before you roll.
        </p>
        <p>
          <b>Trading:</b> offer any swap to the other players, or trade with the bank at 4:1. Harbors on the coast give 3:1, or 2:1 for one resource.
        </p>
        <p>
          <b>Bonuses:</b> the Longest Road goes to the first unbroken road of 5+; someone must beat it to take it, and an enemy Settlement can cut it.
          The Largest Army goes to the first player with 3 Knights played, and moves only to someone with more.
        </p>
      </div>
    </ModalShell>
  );
}

const PIPS_OF = (n: number) => 6 - Math.abs(7 - n);
/** Turn 0 is setup; turns 1..n are round 1, and so on. */
const roundOf = (turn: number, players: number) => (turn <= 0 ? 0 : Math.floor((turn - 1) / players) + 1);

function GameStatsView({ state, seats, order }: { state: GameState; seats: SeatInfo[]; order: number[] }) {
  const st = state.stats;
  const totalRolls = st.rolls.reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...st.rolls.slice(2), ...Array.from({ length: 11 }, (_, i) => (totalRolls * PIPS_OF(i + 2)) / 36));
  const rounds = roundOf(state.turn, state.playerCount);
  const rows: { label: string; title: string; value: (p: number) => number | string }[] = [
    { label: "Cards rolled", title: "Cards collected from dice rolls", value: (p) => st.produced[p] },
    { label: "Blocked", title: "Cards the robber stopped them collecting", value: (p) => st.blocked[p] },
    { label: "Stolen", title: "Cards they stole with the robber", value: (p) => st.stolen[p] },
    { label: "Lost", title: "Cards stolen from them", value: (p) => st.lostToSteals[p] },
    { label: "Discarded", title: "Cards dropped on a 7", value: (p) => st.discarded[p] },
    { label: "Trades", title: "Trades with players / with the bank", value: (p) => `${st.playerTrades[p]} / ${st.bankTrades[p]}` },
    { label: "Dev cards", title: "Development cards bought", value: (p) => st.devBought[p] },
    { label: "Knights", title: "Knights played", value: (p) => state.players[p].knightsPlayed },
    { label: "Road", title: "Longest road length", value: (p) => state.roadLengths[p] }
  ];
  return (
    <div className="stats">
      <p className="muted small-note">
        {plural(totalRolls, "roll")} over {plural(rounds, "round")}. Bars show how often each total came up; the line marks the average you'd expect.
      </p>
      <div className="dice-chart" role="img" aria-label="How often each dice total was rolled">
        {Array.from({ length: 11 }, (_, i) => {
          const n = i + 2;
          const expected = (totalRolls * PIPS_OF(n)) / 36;
          return (
            <div key={n} className="dc-col" title={`${n}: rolled ${st.rolls[n]} times (about ${expected.toFixed(1)} expected)`}>
              <div className="dc-plot">
                <div className={`dc-bar ${n === 7 ? "seven" : n === 6 || n === 8 ? "red" : ""}`} style={{ height: `${(st.rolls[n] / max) * 100}%` }}>
                  {st.rolls[n] > 0 && <span>{st.rolls[n]}</span>}
                </div>
                <div className="dc-exp" style={{ bottom: `${(expected / max) * 100}%` }} />
              </div>
              <div className="dc-label">{n}</div>
            </div>
          );
        })}
      </div>
      {order.length > 3 && <p className="muted small-note scroll-hint">Swipe the table sideways to see every player.</p>}
      <div className="stats-table-wrap">
        <table className="stats-table">
          <thead>
            <tr>
              <th />
              {order.map((p) => (
                <th key={p} style={{ ["--pc" as string]: PLAYER_COLORS[p] }}>
                  <span className="seat-dot" /> {seats[p].name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <th title={row.title}>{row.label}</th>
                {order.map((p) => (
                  <td key={p}>{row.value(p)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function LogModal({ state, seats, onClose }: { state: GameState; seats: SeatInfo[]; onClose: () => void }) {
  const [who, setWho] = useState<number | "all">("all");
  const rounds = useMemo(() => {
    const groups: { round: number; entries: GameState["log"] }[] = [];
    for (const e of state.log) {
      if (who !== "all" && e.player !== who) continue;
      const round = roundOf(e.turn, state.playerCount);
      const last = groups[groups.length - 1];
      if (last && last.round === round) last.entries.push(e);
      else groups.push({ round, entries: [e] });
    }
    return groups.reverse();
  }, [state.log, state.playerCount, who]);
  return (
    <ModalShell title="Game log" onClose={onClose} wide>
      <div className="log-filter">
        <button className={`chip ${who === "all" ? "active" : ""}`} onClick={() => setWho("all")}>
          Everyone
        </button>
        {seats.slice(0, state.playerCount).map((seat, p) => (
          <button key={p} className={`chip ${who === p ? "active" : ""}`} style={{ ["--pc" as string]: PLAYER_COLORS[p] }} onClick={() => setWho(p)}>
            <span className="seat-dot" /> {seat.name}
          </button>
        ))}
      </div>
      <div className="full-log">
        {rounds.length === 0 && <p className="muted">Nothing yet.</p>}
        {rounds.map((g) => (
          <section key={g.round}>
            <h3>{g.round === 0 ? "Setup" : `Round ${g.round}`}</h3>
            {[...g.entries].reverse().map((e, i) => (
              <div key={i} className="log-line" style={{ ["--pc" as string]: e.player !== null ? PLAYER_COLORS[e.player] : "#8a7a80" }}>
                {e.text}
              </div>
            ))}
          </section>
        ))}
      </div>
    </ModalShell>
  );
}
