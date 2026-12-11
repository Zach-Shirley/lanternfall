import { useEffect, useRef } from "react";
import { RESOURCE_NAME } from "../engine/terms";
import { DEFAULT_OPTIONS, RESOURCES, type GameOptions, type Hand, type Resource } from "../engine/types";
import { TerrainIcon } from "./Board";
import { RESOURCE_COLOR, TERRAIN_GRADIENT } from "./theme";

export function ResIcon({ r, size = 22 }: { r: Resource; size?: number }) {
  const [a, b] = TERRAIN_GRADIENT[r];
  return (
    <svg width={size} height={size} viewBox="-22 -22 44 44" className="res-icon" aria-hidden>
      <defs>
        <linearGradient id={`ri-${r}`} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stopColor={a} />
          <stop offset="100%" stopColor={b} />
        </linearGradient>
      </defs>
      <rect x={-21} y={-21} width={42} height={42} rx={12} fill={`url(#ri-${r})`} />
      <g transform="translate(0,1) scale(0.95)">
        <TerrainIcon terrain={r} />
      </g>
    </svg>
  );
}

export function Cost({ cost }: { cost: Hand }) {
  return (
    <span className="cost">
      {RESOURCES.flatMap((r) =>
        Array.from({ length: cost[r] }, (_, i) => (
          <span key={`${r}${i}`} className="cost-dot" style={{ background: RESOURCE_COLOR[r] }} title={RESOURCE_NAME[r]} />
        ))
      )}
    </span>
  );
}

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]]
};

export function Die({ value, rolling, red }: { value: number; rolling?: boolean; red?: boolean }) {
  return (
    <svg className={`die ${rolling ? "rolling" : ""}`} viewBox="0 0 100 100" width={44} height={44} aria-label={`die showing ${value}`}>
      <rect x={4} y={4} width={92} height={92} rx={24} className={red ? "die-face red" : "die-face"} />
      {PIPS[value].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={8.5} className="die-pip" />
      ))}
    </svg>
  );
}

export function HandPicker({
  value,
  onChange,
  max,
  label
}: {
  value: Hand;
  onChange: (h: Hand) => void;
  max?: Hand;
  label?: string;
}) {
  return (
    <div className="hand-picker">
      {label && <div className="picker-label">{label}</div>}
      <div className="picker-row">
        {RESOURCES.map((r) => {
          const limit = max ? max[r] : 19;
          return (
            <div key={r} className="picker-cell">
              <button
                className={`picker-card ${value[r] > 0 ? "picked" : ""}`}
                disabled={value[r] >= limit}
                onClick={() => onChange({ ...value, [r]: value[r] + 1 })}
                title={`Add ${RESOURCE_NAME[r]}`}
              >
                <ResIcon r={r} size={34} />
                {value[r] > 0 && <span className="picker-count">{value[r]}</span>}
              </button>
              <button className="picker-minus" disabled={value[r] <= 0} onClick={() => onChange({ ...value, [r]: value[r] - 1 })} aria-label={`Remove ${RESOURCE_NAME[r]}`}>
                −
              </button>
              {max && <span className="picker-max">of {max[r]}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function HandSummary({ hand }: { hand: Hand }) {
  const parts = RESOURCES.filter((r) => hand[r] > 0);
  if (!parts.length) return <span className="muted">nothing</span>;
  return (
    <span className="hand-summary">
      {parts.map((r) => (
        <span key={r} className="hs-item">
          <ResIcon r={r} size={18} />
          {hand[r]}
        </span>
      ))}
    </span>
  );
}

/** A short message that clears itself after a few seconds (or on tap). */
export function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const t = setTimeout(() => close.current(), 3500);
    return () => clearTimeout(t);
  }, [message]);
  return (
    <div className="toast" role="status" onClick={onClose}>
      {message}
    </div>
  );
}

/** Points to win, friendly robber and balanced dice, as rows for the menu and the online lobby. */
export function OptionsPicker({ options, onChange, disabled }: { options: GameOptions; onChange: (patch: Partial<GameOptions>) => void; disabled?: boolean }) {
  return (
    <>
      <div className="setup-row">
        <span className="setup-label">Points to win</span>
        <div className="seg">
          {[8, 10, 12, 15].map((n) => (
            <button key={n} disabled={disabled} className={options.vpToWin === n ? "active" : ""} onClick={() => onChange({ vpToWin: n })}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="setup-row">
        <span className="setup-label" title="The robber can't be placed next to a player with 2 or fewer points">
          Friendly robber
        </span>
        <div className="seg">
          <button disabled={disabled} className={!options.friendlyRobber ? "active" : ""} onClick={() => onChange({ friendlyRobber: false })}>
            Off
          </button>
          <button disabled={disabled} className={options.friendlyRobber ? "active" : ""} onClick={() => onChange({ friendlyRobber: true })}>
            On
          </button>
        </div>
      </div>
      <div className="setup-row">
        <span className="setup-label" title="Rolls come from a shuffled deck of all 36 dice results, so long droughts and streaks are rarer">
          Dice
        </span>
        <div className="seg">
          <button disabled={disabled} className={!options.balancedDice ? "active" : ""} onClick={() => onChange({ balancedDice: false })}>
            Random
          </button>
          <button disabled={disabled} className={options.balancedDice ? "active" : ""} onClick={() => onChange({ balancedDice: true })}>
            Balanced
          </button>
        </div>
      </div>
      <div className="setup-row">
        <span className="setup-label" title="Same-terrain tiles never touch and no corner is worth more than 12 pips">
          Map
        </span>
        <div className="seg">
          <button disabled={disabled} className={!options.balancedMap ? "active" : ""} onClick={() => onChange({ balancedMap: false })}>
            Random
          </button>
          <button disabled={disabled} className={options.balancedMap ? "active" : ""} onClick={() => onChange({ balancedMap: true })}>
            Balanced
          </button>
        </div>
      </div>
    </>
  );
}

/** Short description of non-default options, or "" when all are default. */
export function optionsSummary(o: GameOptions | undefined): string {
  const opt = o ?? DEFAULT_OPTIONS;
  const parts: string[] = [];
  if (opt.vpToWin !== DEFAULT_OPTIONS.vpToWin) parts.push(`First to ${opt.vpToWin}`);
  if (opt.friendlyRobber) parts.push("Friendly robber");
  if (opt.balancedDice) parts.push("Balanced dice");
  if (opt.balancedMap) parts.push("Balanced map");
  return parts.join(" · ");
}
