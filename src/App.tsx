import { useState } from "react";
import type { BotLevel } from "./bots/bot";
import { DEFAULT_OPTIONS, type GameOptions, type GameState } from "./engine/types";
import type { SeatInfo } from "./ui/model";
import { OnlineScreen } from "./net/OnlineScreen";
import { lastSession, storedSession } from "./net/useOnline";
import { OptionsPicker, Toast, optionsSummary } from "./ui/parts";
import { RulesModal, Table } from "./ui/Table";
import { PLAYER_COLORS } from "./ui/theme";
import { clearLocalGame, savedLocalGame, useLocalGame, type LocalConfig } from "./ui/useLocalGame";

type Screen = { kind: "menu" } | { kind: "local"; config: LocalConfig; state?: GameState; key: number } | { kind: "online" };

const BOT_NAMES = ["Wren", "Corvin", "Isolde", "Thane", "Maren", "Oriel"];

function defaultSeats(): SeatInfo[] {
  return [
    { name: "Player 1", kind: "human" },
    { name: BOT_NAMES[1], kind: "bot", level: "normal" },
    { name: BOT_NAMES[2], kind: "bot", level: "normal" },
    { name: BOT_NAMES[3], kind: "bot", level: "normal" },
    { name: BOT_NAMES[4], kind: "bot", level: "normal" },
    { name: BOT_NAMES[5], kind: "bot", level: "normal" }
  ];
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(() => ({
    // A refresh in the middle of an online game goes straight back to it.
    kind: storedSession() ? "online" : "menu"
  }));
  if (screen.kind === "local") {
    return (
      <LocalGame
        key={screen.key}
        config={screen.config}
        state={screen.state}
        onExit={() => setScreen({ kind: "menu" })}
        onNewGame={() => {
          clearLocalGame();
          setScreen({ kind: "local", config: screen.config, key: Date.now() });
        }}
      />
    );
  }
  if (screen.kind === "online") return <OnlineScreen onExit={() => setScreen({ kind: "menu" })} />;
  return (
    <Menu
      onStart={(config) => {
        clearLocalGame();
        setScreen({ kind: "local", config, key: Date.now() });
      }}
      onResume={(config, state) => setScreen({ kind: "local", config, state, key: Date.now() })}
      onOnline={() => setScreen({ kind: "online" })}
    />
  );
}

function LocalGame({ config, state, onExit, onNewGame }: { config: LocalConfig; state?: GameState; onExit: () => void; onNewGame: () => void }) {
  const g = useLocalGame({ config, state });
  return (
    <>
      <Table state={g.state} seats={g.seats} me={g.me} dispatch={g.dispatch} onExit={onExit} onNewGame={onNewGame} />
      {g.error && <Toast message={g.error} onClose={g.clearError} />}
      {g.handoffTo !== null && (
        <div className="modal-back handoff">
          <div className="modal">
            <div className="handoff-dot" style={{ background: PLAYER_COLORS[g.handoffTo], color: PLAYER_COLORS[g.handoffTo] }} />
            <h2>Pass to {g.seats[g.handoffTo].name}</h2>
            <p className="muted">Hands stay hidden until they're ready.</p>
            <button className="primary-btn wide" onClick={g.confirmHandoff}>
              I'm {g.seats[g.handoffTo].name}, show my cards
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function Menu({
  onStart,
  onResume,
  onOnline
}: {
  onStart: (c: LocalConfig) => void;
  onResume: (c: LocalConfig, s: GameState) => void;
  onOnline: () => void;
}) {
  const [count, setCount] = useState(4);
  const [seats, setSeats] = useState<SeatInfo[]>(defaultSeats);
  const [fast, setFast] = useState(false);
  const [options, setOptions] = useState<GameOptions>(DEFAULT_OPTIONS);
  const [rules, setRules] = useState(false);
  const [onlineRoom] = useState(() => (storedSession() ?? lastSession())?.roomCode ?? null);
  const saved = savedLocalGame();

  const update = (i: number, patch: Partial<SeatInfo>) => setSeats((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const active = seats.slice(0, count);
  const anyHuman = active.some((s) => s.kind === "human");

  return (
    <div className="menu">
      <div className="menu-card">
        <div className="wordmark">
          Hex <span>Settlers</span>
        </div>
        <p className="tagline">Settle, trade and build across the island. First to {options.vpToWin} victory points wins.</p>

        {saved && (
          <button className="primary-btn wide" onClick={() => onResume(saved.config, saved.state)}>
            Continue game · turn {saved.state.turn}
          </button>
        )}

        <div className="setup">
          <div className="setup-row">
            <span className="setup-label">Players</span>
            <div className="seg">
              {[2, 3, 4, 5, 6].map((n) => (
                <button key={n} className={count === n ? "active" : ""} onClick={() => setCount(n)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          {active.map((seat, i) => (
            <div key={i} className="seat-row" style={{ ["--pc" as string]: PLAYER_COLORS[i] }}>
              <span className="seat-dot" />
              <input
                value={seat.name}
                maxLength={14}
                onChange={(e) => update(i, { name: e.target.value })}
                aria-label={`Player ${i + 1} name`}
              />
              <div className="seg small">
                <button className={seat.kind === "human" ? "active" : ""} onClick={() => update(i, { kind: "human", name: seat.kind === "bot" ? `Player ${i + 1}` : seat.name })}>
                  Human
                </button>
                <button className={seat.kind === "bot" && seat.level === "easy" ? "active" : ""} onClick={() => update(i, { kind: "bot", level: "easy" as BotLevel, name: seat.kind === "human" ? BOT_NAMES[i] : seat.name })}>
                  Easy bot
                </button>
                <button className={seat.kind === "bot" && seat.level !== "easy" ? "active" : ""} onClick={() => update(i, { kind: "bot", level: "normal" as BotLevel, name: seat.kind === "human" ? BOT_NAMES[i] : seat.name })}>
                  Bot
                </button>
              </div>
            </div>
          ))}
          <div className="setup-row">
            <span className="setup-label">Bot speed</span>
            <div className="seg">
              <button className={!fast ? "active" : ""} onClick={() => setFast(false)}>
                Normal
              </button>
              <button className={fast ? "active" : ""} onClick={() => setFast(true)}>
                Fast
              </button>
            </div>
          </div>
          <details className="more-options">
            <summary>
              House rules <span className="muted">{optionsSummary(options) || "Standard"}</span>
            </summary>
            <OptionsPicker options={options} onChange={(patch) => setOptions((o) => ({ ...o, ...patch }))} />
          </details>
        </div>

        <button
          className="primary-btn wide big"
          onClick={() => onStart({ seats: active.map((s, i) => ({ ...s, name: s.name.trim() || `Player ${i + 1}` })), pace: fast ? 0.4 : 1, options })}
        >
          {anyHuman ? "Start game" : "Watch the bots play"}
        </button>
        <div className="turn-row">
          <button className="secondary-btn" onClick={onOnline}>
            {onlineRoom ? `Rejoin room ${onlineRoom}` : "Play online"}
          </button>
          <button className="secondary-btn" onClick={() => setRules(true)}>
            How to play
          </button>
        </div>
        <p className="fine">Hex Settlers is an original game in the settle-and-trade genre. Several humans can share one screen: hands stay hidden between turns.</p>
      </div>
      {rules && <RulesModal onClose={() => setRules(false)} vpToWin={options.vpToWin} />}
    </div>
  );
}
