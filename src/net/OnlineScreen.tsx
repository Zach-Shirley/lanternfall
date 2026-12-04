export function OnlineScreen({ onExit }: { onExit: () => void }) {
  return (
    <div className="menu">
      <div className="menu-card">
        <div className="wordmark">
          Lantern<span>fall</span>
        </div>
        <p className="tagline">Online play is coming soon.</p>
        <button className="secondary-btn wide" onClick={onExit}>
          Back
        </button>
      </div>
    </div>
  );
}
