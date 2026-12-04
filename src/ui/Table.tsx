import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  canAfford,
  hiddenVictoryPoints,
  legalBeaconSpots,
  legalLanternSpots,
  legalRoadSpots,
  publicVictoryPoints,
  stealTargets,
  tradeRatio,
  victoryPoints
} from "../engine/game";
import { OMEN_NAME, OMEN_TEXT, RESOURCE_NAME } from "../engine/terms";
import { COSTS, RESOURCES, emptyHand, handSize, type Action, type GameState, type Hand, type OmenKind, type Resource } from "../engine/types";
import { Board, type Highlights } from "./Board";
import type { SeatInfo } from "./model";
import { Cost, Die, HandPicker, HandSummary, ResIcon } from "./parts";
import { isMuted, setMuted, sfx } from "./sound";
import { PLAYER_COLORS } from "./theme";

type BuildMode = "road" | "lantern" | "beacon" | null;
type Modal = null | "trade" | "windfall" | "tithe" | "rules";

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
      return state.winner === me ? "You lit the isles. Victory!" : `${name(state.winner!)} wins.`;
    case "setup": {
      const p = state.setup.order[state.setup.pos];
      const round = state.setup.pos < state.playerCount ? "first" : "second";
      if (p === me) return state.setup.step === "lantern" ? `Place your ${round} Lantern on a glowing corner` : "Lay a Causeway from that Lantern";
      return `${name(p)} is placing their ${round} Lantern…`;
    }
    case "roll":
      return mine ? "Roll the dice, or send a Warden first" : `${name(cur)} is about to roll`;
    case "discard": {
      if (me !== null && state.pendingDiscard[me] > 0) return `The Fog takes its toll: drop ${state.pendingDiscard[me]} cards`;
      const waiting = state.pendingDiscard.map((n, i) => (n > 0 ? name(i) : null)).filter(Boolean);
      return `Waiting for ${waiting.join(", ")} to drop cards`;
    }
    case "fog":
      return mine ? "Move the Fog to a new tile" : `${name(cur)} is moving the Fog`;
    case "crew":
      return mine ? `Lay ${state.crewRoadsLeft} free Causeway${state.crewRoadsLeft === 1 ? "" : "s"}` : `${name(cur)}'s crew is building`;
    case "main":
      if (state.trade && me !== null && state.trade.from !== me && state.trade.responses[me] === "pending") return `${name(state.trade.from)} offers a trade`;
      return mine ? "Build, trade, or end your turn" : `${name(cur)}'s turn`;
  }
}

export function Table({ state, seats, me, dispatch, onExit, onNewGame, banner }: Props) {
  const [mode, setMode] = useState<BuildMode>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [victimPick, setVictimPick] = useState<{ tile: number; targets: number[] } | null>(null);
  const [muted, setMutedState] = useState(isMuted());
  const [rolling, setRolling] = useState(false);

  const myTurn = me !== null && state.current === me;
  const meP = me !== null ? state.players[me] : null;

  // Reset transient UI when the phase or turn moves on.
  useEffect(() => {
    setMode(null);
    setVictimPick(null);
  }, [state.phase, state.current]);
  useEffect(() => {
    if (state.phase !== "main" && (modal === "trade" || modal === "windfall" || modal === "tithe")) setModal(null);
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
      if (state.dice[0] + state.dice[1] === 7) setTimeout(() => sfx.fog(), 300);
      else if (me !== null && state.lastProduction && handSize(state.lastProduction.gains[me]) > 0) setTimeout(() => sfx.gain(), 350);
    }
    const builtCount = (s: GameState) => s.buildings.filter(Boolean).length + s.buildings.filter((b) => b?.kind === "beacon").length;
    if (builtCount(state) > builtCount(p)) sfx.light();
    else if (state.roads.filter((r) => r !== null).length > p.roads.filter((r) => r !== null).length) sfx.build();
    if (p.current !== state.current && state.current === me && state.phase === "roll") sfx.turn();
    if (state.phase === "over" && p.phase !== "over") sfx.win();
  }, [state, me]);

  const highlights: Highlights = useMemo(() => {
    if (me === null) return {};
    const s = state;
    if (s.phase === "setup" && s.setup.order[s.setup.pos] === me) {
      return s.setup.step === "lantern" ? { vertices: legalLanternSpots(s, me) } : { edges: legalRoadSpots(s, me) };
    }
    if (!myTurn) return {};
    if (s.phase === "crew") return { edges: legalRoadSpots(s, me) };
    if (s.phase === "fog") return { tiles: s.board.tiles.filter((t) => t.id !== s.fogTile).map((t) => t.id) };
    if (s.phase === "main") {
      if (mode === "road") return { edges: legalRoadSpots(s, me) };
      if (mode === "lantern") return { vertices: legalLanternSpots(s, me) };
      if (mode === "beacon") return { vertices: legalBeaconSpots(s, me) };
    }
    return {};
  }, [state, me, myTurn, mode]);

  const hitTiles = useMemo(() => {
    if (!state.dice || state.phase === "setup") return [];
    const roll = state.dice[0] + state.dice[1];
    if (roll === 7) return [];
    return state.board.tiles.filter((t) => t.number === roll && t.id !== state.fogTile).map((t) => t.id);
  }, [state.dice, state.board, state.fogTile, state.phase]);

  const onVertex = (v: number) => {
    if (me === null) return;
    if (state.phase === "setup") dispatch({ type: "build", player: me, kind: "lantern", at: v });
    else if (mode === "lantern" || mode === "beacon") {
      dispatch({ type: "build", player: me, kind: mode, at: v });
      setMode(null);
    }
  };
  const onEdge = (e: number) => {
    if (me === null) return;
    dispatch({ type: "build", player: me, kind: "road", at: e });
    if (state.phase === "main") setMode(null);
  };
  const onTile = (t: number) => {
    if (me === null) return;
    const targets = stealTargets(state, t, me);
    if (targets.length <= 1) dispatch({ type: "moveFog", player: me, tile: t, victim: targets[0] ?? null });
    else setVictimPick({ tile: t, targets });
  };

  const canBuild = (kind: "road" | "lantern" | "beacon") => {
    if (!myTurn || state.phase !== "main" || !meP || me === null) return false;
    if (!canAfford(meP.hand, COSTS[kind])) return false;
    if (kind === "road") return meP.roadsLeft > 0 && legalRoadSpots(state, me).length > 0;
    if (kind === "lantern") return meP.lanternsLeft > 0 && legalLanternSpots(state, me).length > 0;
    return meP.beaconsLeft > 0 && legalBeaconSpots(state, me).length > 0;
  };

  const playable = (o: OmenKind) => {
    if (!myTurn || state.omenPlayedThisTurn || o === "lamplighter") return false;
    if (o === "warden") return state.phase === "roll" || state.phase === "main";
    return state.phase === "main";
  };
  const playOmen = (o: OmenKind) => {
    if (me === null || !playable(o)) return;
    if (o === "windfall") setModal("windfall");
    else if (o === "tithe") setModal("tithe");
    else if (o === "warden" || o === "crew") dispatch({ type: "playOmen", player: me, omen: o });
  };

  const roll = () => me !== null && dispatch({ type: "roll", player: me });

  const status = statusText(state, seats, me);
  const dice = state.dice;
  const mustDiscard = me !== null && state.phase === "discard" && state.pendingDiscard[me] > 0;
  const mustRespond = me !== null && state.phase === "main" && state.trade && state.trade.from !== me && state.trade.responses[me] === "pending";

  return (
    <div className="table">
      <header className="topbar">
        <button className="ghost-btn" onClick={onExit} aria-label="Back to menu">
          ‹ Menu
        </button>
        <div className="wordmark small">
          Lantern<span>fall</span>
        </div>
        <div className="topbar-right">
          {banner}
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
        <section className="board-wrap">
          <div className={`status ${myTurn || mustDiscard || mustRespond ? "status-you" : ""}`} style={{ ["--pc" as string]: PLAYER_COLORS[state.phase === "setup" ? state.setup.order[state.setup.pos] : state.current] }}>
            <span className="status-dot" />
            {status}
          </div>
          <Board state={state} highlights={highlights} hitTiles={hitTiles} hitKey={state.turn} onVertex={onVertex} onEdge={onEdge} onTile={onTile} />
          {state.trade && <OfferPanel state={state} seats={seats} me={me} dispatch={dispatch} />}
          {victimPick && me !== null && (
            <div className="float-card victim">
              <div className="fc-title">Steal from…</div>
              <div className="victim-row">
                {victimPick.targets.map((p) => (
                  <button key={p} className="victim-btn" style={{ ["--pc" as string]: PLAYER_COLORS[p] }} onClick={() => dispatch({ type: "moveFog", player: me, tile: victimPick.tile, victim: p })}>
                    <span className="seat-dot" />
                    {seats[p].name}
                    <span className="muted">{cardCount(state, p)} cards</span>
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
              {(meP.omens.length > 0 || meP.newOmens.length > 0) && (
                <div className="omen-cards">
                  {meP.omens.map((o, i) => (
                    <button key={`o${i}`} className={`omen-card ${playable(o) ? "playable" : ""} omen-${o}`} onClick={() => playOmen(o)} title={OMEN_TEXT[o]} disabled={!playable(o)}>
                      <span className="omen-name">{OMEN_NAME[o]}</span>
                      <span className="omen-text">{OMEN_TEXT[o]}</span>
                    </button>
                  ))}
                  {meP.newOmens.map((o, i) => (
                    <div key={`n${i}`} className={`omen-card new omen-${o}`} title={`${OMEN_TEXT[o]} (new: playable next turn)`}>
                      <span className="omen-name">{OMEN_NAME[o]}</span>
                      <span className="omen-text">{o === "lamplighter" ? OMEN_TEXT[o] : "New: playable next turn"}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        <aside className="side">
          <div className="players">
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
                    <span className="vp" title={hidden ? `${hidden} hidden from Lamplighters` : "Glow"}>
                      {vp}
                      <small>Glow</small>
                    </span>
                  </div>
                  <div className="player-stats">
                    <span title="Resource cards">{cardCount(state, p)} cards</span>
                    <span title="Omens held">{pl.omens.length + pl.newOmens.length} omens</span>
                    <span title="Longest continuous Causeway">road {state.roadLengths[p]}</span>
                    <span title="Wardens played">{pl.wardensPlayed} wardens</span>
                  </div>
                  <div className="badges">
                    {state.longestRoad === p && <span className="badge">Longest Causeway +2</span>}
                    {state.nightWatch === p && <span className="badge">Night Watch +2</span>}
                    {hidden > 0 && <span className="badge dim">+{hidden} hidden</span>}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="actions">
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

            {myTurn && state.phase === "crew" && (
              <button className="secondary-btn wide" onClick={() => me !== null && dispatch({ type: "endCrew", player: me })}>
                Stop building
              </button>
            )}

            <div className="build-grid">
              {(
                [
                  ["road", "Causeway", COSTS.road],
                  ["lantern", "Lantern", COSTS.lantern],
                  ["beacon", "Beacon", COSTS.beacon]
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
                disabled={!myTurn || state.phase !== "main" || !meP || !canAfford(meP.hand, COSTS.omen) || state.deck.length === 0}
                onClick={() => me !== null && dispatch({ type: "buyOmen", player: me })}
              >
                <span className="build-label">Omen ({state.deck.length})</span>
                <Cost cost={COSTS.omen} />
              </button>
            </div>
            <div className="turn-row">
              <button className="secondary-btn" disabled={!myTurn || state.phase !== "main" || !!state.trade} onClick={() => setModal("trade")}>
                Trade
              </button>
              <button className="primary-btn" disabled={!myTurn || state.phase !== "main"} onClick={() => me !== null && dispatch({ type: "endTurn", player: me })}>
                End turn
              </button>
            </div>
            {mode && <div className="hint">Tap a glowing spot on the board. Tap the button again to cancel.</div>}
          </div>

          <div className="log">
            {[...state.log].reverse().slice(0, 40).map((entry, i) => (
              <div key={state.log.length - i} className="log-line" style={{ ["--pc" as string]: entry.player !== null ? PLAYER_COLORS[entry.player] : "#8a7a80" }}>
                {entry.text}
              </div>
            ))}
          </div>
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
      {(modal === "windfall" || modal === "tithe") && me !== null && (
        <OmenModal kind={modal} state={state} me={me} dispatch={dispatch} onClose={() => setModal(null)} />
      )}
      {modal === "rules" && <RulesModal onClose={() => setModal(null)} />}
      {state.phase === "over" && <GameOver state={state} seats={seats} me={me} onExit={onExit} onNewGame={onNewGame} />}
    </div>
  );
}

function OfferPanel({ state, seats, me, dispatch }: { state: GameState; seats: SeatInfo[]; me: number | null; dispatch: (a: Action) => void }) {
  const t = state.trade!;
  const mine = t.from === me;
  return (
    <div className="offer" style={{ ["--pc" as string]: PLAYER_COLORS[t.from] }}>
      <div className="offer-title">{mine ? "Your offer" : `${seats[t.from].name} offers`}</div>
      <div className="offer-body">
        <div>
          <span className="muted">gives</span> <HandSummary hand={t.give} />
        </div>
        <div>
          <span className="muted">wants</span> <HandSummary hand={t.get} />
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

function ModalShell({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose?: () => void; wide?: boolean }) {
  return (
    <div className="modal-back" onClick={onClose}>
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
    <ModalShell title={`The Fog takes ${need}`}>
      <p className="muted">You hold more than 7 cards. Choose {need} to drop.</p>
      <HandPicker value={pick} onChange={(h) => handSize(h) <= need && setPick(h)} max={hand} />
      <button className="primary-btn wide" disabled={handSize(pick) !== need} onClick={() => dispatch({ type: "discard", player: me, cards: pick })}>
        Drop {handSize(pick)} / {need}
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
                disabled={!bankGive || bankGive === r || state.bank[r] === 0}
                onClick={() => bankGive && dispatch({ type: "bankTrade", player: me, give: bankGive, get: r })}
              >
                <ResIcon r={r} size={34} />
                <span>{RESOURCE_NAME[r]}</span>
              </button>
            ))}
          </div>
          <p className="muted">Ferries improve your rate: 3:1 for any resource, or 2:1 for one resource.</p>
        </>
      )}
    </ModalShell>
  );
}

function OmenModal({ kind, state, me, dispatch, onClose }: { kind: "windfall" | "tithe"; state: GameState; me: number; dispatch: (a: Action) => void; onClose: () => void }) {
  const [pick, setPick] = useState<Hand>(emptyHand());
  const count = kind === "windfall" ? 2 : 1;
  const resources = RESOURCES.flatMap((r) => Array<Resource>(pick[r]).fill(r));
  return (
    <ModalShell title={kind === "windfall" ? "Windfall: take 2" : "Tithe: name a resource"} onClose={onClose}>
      <p className="muted">{OMEN_TEXT[kind]}</p>
      <HandPicker value={pick} onChange={(h) => handSize(h) <= count && setPick(h)} max={kind === "windfall" ? state.bank : undefined} />
      <button
        className="primary-btn wide"
        disabled={handSize(pick) !== count}
        onClick={() => {
          dispatch({ type: "playOmen", player: me, omen: kind, resources });
          onClose();
        }}
      >
        Play {OMEN_NAME[kind]}
      </button>
    </ModalShell>
  );
}

function GameOver({ state, seats, me, onExit, onNewGame }: { state: GameState; seats: SeatInfo[]; me: number | null; onExit: () => void; onNewGame?: () => void }) {
  const ranking = state.players.map((_, p) => p).sort((a, b) => victoryPoints(state, b) - victoryPoints(state, a));
  const w = state.winner!;
  return (
    <ModalShell title={w === me ? "The isles are yours" : `${seats[w].name} wins`}>
      <div className="final">
        {ranking.map((p) => (
          <div key={p} className={`final-row ${p === w ? "winner" : ""}`} style={{ ["--pc" as string]: PLAYER_COLORS[p] }}>
            <span className="seat-dot" />
            <span className="player-name">{seats[p].name}</span>
            <span className="muted">
              {hiddenVictoryPoints(state, p) ? `${hiddenVictoryPoints(state, p)} from Lamplighters · ` : ""}
              {state.longestRoad === p ? "Longest Causeway · " : ""}
              {state.nightWatch === p ? "Night Watch · " : ""}
            </span>
            <span className="vp">
              {victoryPoints(state, p)}
              <small>Glow</small>
            </span>
          </div>
        ))}
      </div>
      <div className="turn-row">
        <button className="secondary-btn" onClick={onExit}>
          Menu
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

export function RulesModal({ onClose }: { onClose: () => void }) {
  return (
    <ModalShell title="How to play" onClose={onClose} wide>
      <div className="rules">
        <p>
          <b>Goal:</b> be first to <b>10 Glow</b> on your own turn. Lanterns are worth 1, Beacons 2, the Longest Causeway and the Night Watch 2 each, and
          each Lamplighter Omen 1.
        </p>
        <p>
          <b>Setup:</b> each player places a Lantern and a Causeway, then again in reverse order. Your second Lantern pays one card from each tile it
          touches.
        </p>
        <p>
          <b>Each turn:</b> roll two dice. Every tile showing that number pays its resource: 1 card per touching Lantern, 2 per Beacon. Then build, trade
          and end your turn.
        </p>
        <ul>
          <li>
            <b>Causeway</b> (Driftwood + Kilnstone): extends your network along an edge.
          </li>
          <li>
            <b>Lantern</b> (Driftwood + Kilnstone + Mothsilk + Glowgrain): on a corner touching your Causeway, with no light on any neighbouring corner.
          </li>
          <li>
            <b>Beacon</b> (2 Glowgrain + 3 Starsilver): upgrades one of your Lanterns.
          </li>
          <li>
            <b>Omen</b> (Mothsilk + Glowgrain + Starsilver): a random card. Play one per turn, not on the turn you drew it.
          </li>
        </ul>
        <p>
          <b>A roll of 7</b> brings the Fog: anyone with more than 7 cards drops half, then the roller moves the Fog to a new tile. That tile stops
          paying, and the roller steals a card from someone with a light on it. A <b>Warden</b> Omen moves the Fog too, even before you roll.
        </p>
        <p>
          <b>Trading:</b> offer any swap to the other players, or trade with the bank at 4:1. Ferries on the coast give 3:1, or 2:1 for one resource.
        </p>
        <p>
          <b>Bonuses:</b> the Longest Causeway goes to the first unbroken road of 5+; someone must beat it to take it, and an enemy Lantern can cut it.
          The Night Watch goes to the first player with 3 Wardens played, and moves only to someone with more.
        </p>
      </div>
    </ModalShell>
  );
}
