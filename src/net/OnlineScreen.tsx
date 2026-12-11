import { useEffect, useState } from "react";
import { canAfford } from "../engine/game";
import { DEFAULT_OPTIONS, type Action } from "../engine/types";
import type { SeatInfo } from "../ui/model";
import { OptionsPicker, Toast } from "../ui/parts";
import { Table } from "../ui/Table";
import { PLAYER_COLORS } from "../ui/theme";
import { lastSession, useOnline } from "./useOnline";

const NAME_KEY = "lanternfall.online.name";

export function OnlineScreen({ onExit }: { onExit: () => void }) {
  const net = useOnline();
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? "");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(NAME_KEY, name);
    } catch {
      /* ignore */
    }
  }, [name]);

  const snap = net.snapshot;
  const last = snap ? null : lastSession();
  // An offer we can't meet has only one answer: give it, after a moment to see what was asked.
  const view = snap?.stage === "playing" ? snap.view : null;
  const cantMeet = !!view?.trade && view.phase === "main" && view.trade.responses[snap!.you] === "pending" && !canAfford(view.players[snap!.you].hand, view.trade.get);
  useEffect(() => {
    if (!cantMeet) return;
    const t = setTimeout(() => void net.act({ type: "respondTrade", player: snap!.you, accept: false }), 1400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cantMeet]);

  const leave = async () => {
    if (snap?.stage === "playing" && snap.view?.phase !== "over" && !window.confirm("Leave this game? A bot takes over your seat.")) return;
    await net.leave();
    onExit();
  };

  if (snap && snap.stage === "playing" && snap.view) {
    const seats: SeatInfo[] = snap.seats.map((s) => ({
      name: s.name,
      kind: s.kind === "human" ? "remote" : "bot",
      level: snap.settings.level,
      connected: s.connected
    }));
    const dispatch = (a: Action) => void net.act(a);
    const host = snap.seats[snap.you]?.isHost;
    return (
      <>
        <Table
          state={snap.view}
          seats={seats}
          me={snap.you}
          dispatch={dispatch}
          onExit={leave}
          onNewGame={host ? () => void net.rematch() : undefined}
          banner={
            <span className="net-pill" title="Room code">
              Room {snap.code} {net.connected ? "· online" : "· reconnecting…"}
            </span>
          }
        />
        {net.error && <Toast message={net.error} onClose={net.clearError} />}
      </>
    );
  }

  const serverLine =
    net.status === "checking"
      ? "Connecting to the server…"
      : net.status === "waking"
        ? "Waking the free server. This can take up to a minute the first time."
        : net.status === "unreachable"
          ? "The server didn't answer."
          : net.connected
            ? "Server ready."
            : "Connecting…";

  return (
    <div className="menu">
      <div className="menu-card online-card">
        <div className="wordmark">
          Hex <span>Settlers</span>
        </div>
        {snap ? (
          <Lobby net={net} onLeave={leave} />
        ) : (
          <>
            <p className="tagline">Play with friends on their own devices. Create a room and share its code; empty seats are filled by bots.</p>
            <p className="muted">{serverLine}</p>
            {net.status === "unreachable" && (
              <button className="secondary-btn wide" onClick={net.retry}>
                Try again
              </button>
            )}
            <div className="setup">
              <div className="seat-row" style={{ ["--pc" as string]: PLAYER_COLORS[0] }}>
                <span className="seat-dot" />
                <input placeholder="Your name" value={name} maxLength={14} onChange={(e) => setName(e.target.value)} aria-label="Your name" />
              </div>
              {last && (
                <button
                  className="primary-btn wide"
                  disabled={!net.connected || busy || net.resuming}
                  onClick={async () => {
                    setBusy(true);
                    await net.rejoin();
                    setBusy(false);
                  }}
                >
                  Rejoin room {last.roomCode}
                </button>
              )}
              <button
                className={`${last ? "secondary-btn" : "primary-btn"} wide`}
                disabled={!net.connected || busy || net.resuming}
                onClick={async () => {
                  setBusy(true);
                  await net.create(name || "Player", { seats: 4, level: "normal", options: DEFAULT_OPTIONS });
                  setBusy(false);
                }}
              >
                Create a room
              </button>
              <div className="seat-row">
                <input placeholder="Room code" value={code} maxLength={5} onChange={(e) => setCode(e.target.value.toUpperCase())} aria-label="Room code" />
                <button
                  className="secondary-btn"
                  disabled={!net.connected || busy || code.length < 5}
                  onClick={async () => {
                    setBusy(true);
                    await net.join(code, name || "Player");
                    setBusy(false);
                  }}
                >
                  Join
                </button>
              </div>
            </div>
            {net.error && <p className="warn-text">{net.error}</p>}
            <button className="ghost-btn" onClick={onExit}>
              ‹ Back to menu
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function Lobby({ net, onLeave }: { net: ReturnType<typeof useOnline>; onLeave: () => void }) {
  const snap = net.snapshot!;
  const host = snap.seats[snap.you]?.isHost;
  return (
    <>
      <p className="tagline">Share this code. Friends open Hex Settlers, choose Play online and enter it.</p>
      <div className="code">{snap.code}</div>
      <div className="setup">
        <div className="setup-row">
          <span className="setup-label">Seats</span>
          <div className="seg">
            {[2, 3, 4, 5, 6].map((n) => (
              <button key={n} disabled={!host} className={snap.settings.seats === n ? "active" : ""} onClick={() => void net.settings({ seats: n })}>
                {n}
              </button>
            ))}
          </div>
        </div>
        <div className="setup-row">
          <span className="setup-label">Bots</span>
          <div className="seg">
            {(["easy", "normal"] as const).map((l) => (
              <button key={l} disabled={!host} className={snap.settings.level === l ? "active" : ""} onClick={() => void net.settings({ level: l })}>
                {l === "easy" ? "Easy" : "Normal"}
              </button>
            ))}
          </div>
        </div>
        <OptionsPicker
          options={snap.settings.options ?? DEFAULT_OPTIONS}
          disabled={!host}
          onChange={(patch) => void net.settings({ options: patch })}
        />
        {snap.seats.map((s, i) => (
          <div key={i} className="seat-row" style={{ ["--pc" as string]: PLAYER_COLORS[i] }}>
            <span className="seat-dot" />
            <span className="player-name">
              {s.kind === "empty" ? <span className="muted">Open seat (bot if empty)</span> : s.name}
              {i === snap.you && <span className="tag">you</span>}
              {s.isHost && <span className="tag">host</span>}
              {s.kind === "human" && !s.connected && <span className="tag warn">away</span>}
            </span>
          </div>
        ))}
      </div>
      {host ? (
        <button className="primary-btn wide big" onClick={() => void net.start()}>
          Start game
        </button>
      ) : (
        <p className="muted">Waiting for the host to start…</p>
      )}
      {net.error && <p className="warn-text">{net.error}</p>}
      <button className="ghost-btn" onClick={onLeave}>
        Leave room
      </button>
    </>
  );
}
