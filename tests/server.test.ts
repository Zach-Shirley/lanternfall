import { afterEach, describe, expect, it } from "vitest";
import { io as connect, type Socket } from "socket.io-client";
import { createLanternServer } from "../server/server";
import { legalSettlementSpots, legalRoadSpots } from "../src/engine/game";
import type { AckResult, ClientToServerEvents, RoomConnection, RoomSnapshot, ServerToClientEvents } from "../src/net/protocol";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const fn of cleanup.reverse()) await fn();
  cleanup = [];
});

async function setup() {
  const server = createLanternServer(undefined, { botDelayMs: 5, turnTimeoutMs: 60_000 });
  const port = await server.listen(0);
  cleanup.push(() => server.close());
  const client = () => {
    const c: Client = connect(`http://127.0.0.1:${port}`, { transports: ["websocket"], forceNew: true });
    cleanup.push(async () => {
      c.disconnect();
    });
    let latest: RoomSnapshot | null = null;
    c.on("room:state", (s) => (latest = s));
    const call = <T,>(event: keyof ClientToServerEvents, ...args: unknown[]) =>
      new Promise<AckResult<T>>((resolve) => (c.emit as (...a: unknown[]) => void)(event, ...args, resolve));
    return { c, call, latest: () => latest };
  };
  return { server, client };
}

const until = async (cond: () => boolean, ms = 4000) => {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > ms) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 15));
  }
};

describe("online server", () => {
  it("creates, joins, starts with bots and hides other hands", async () => {
    const { client } = await setup();
    const a = client();
    const b = client();
    const created = await a.call<RoomConnection>("room:create", { name: "Ada", settings: { seats: 3, level: "normal" } });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const code = created.data.session.roomCode;
    const joined = await b.call<RoomConnection>("room:join", { code, name: "Bo" });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;
    expect(joined.data.session.seat).toBe(1);

    expect((await b.call("room:start")).ok).toBe(false); // only the host
    expect((await a.call("room:start")).ok).toBe(true);
    await until(() => a.latest()?.stage === "playing");
    const view = a.latest()!.view!;
    expect(view.playerCount).toBe(3);
    expect(a.latest()!.seats[2].kind).toBe("bot");
    expect(view.rng).toBe(0);

    // Seat 1 can't act on seat 0's turn, even by lying about the player.
    const spot = legalSettlementSpots(view, 0)[0];
    expect((await b.call("room:act", { type: "build", player: 0, kind: "settlement", at: spot })).ok).toBe(false);

    // Play the setup for both humans; the bot moves on its own.
    for (let i = 0; i < 40; i++) {
      const s = a.latest()!.view!;
      if (s.phase !== "setup") break;
      const p = s.setup.order[s.setup.pos];
      if (p === 2) {
        await new Promise((r) => setTimeout(r, 30));
        continue;
      }
      const who = p === 0 ? a : b;
      const at = s.setup.step === "settlement" ? legalSettlementSpots(s, p)[0] : legalRoadSpots(s, p)[0];
      const rev = a.latest()!.revision;
      const r = await who.call("room:act", { type: "build", player: p, kind: s.setup.step === "settlement" ? "settlement" : "road", at });
      expect(r.ok).toBe(true);
      await until(() => a.latest()!.revision > rev || a.latest()!.view!.phase !== "setup");
    }
    await until(() => a.latest()!.view!.phase === "roll");
    const va = a.latest()!.view!;
    const vb = b.latest()!.view!;
    // Ada sees her own cards in full but only a count for Bo.
    expect(va.players[1].hand.brick + va.players[1].hand.wool + va.players[1].hand.grain + va.players[1].hand.ore).toBe(0);
    const boTotal = Object.values(vb.players[1].hand).reduce((x, y) => x + y, 0);
    expect(va.players[1].hand.wood).toBe(boTotal);
  });

  it("starts a 6-seat room on the large island, filling seats with bots", async () => {
    const { client } = await setup();
    const a = client();
    const created = await a.call<RoomConnection>("room:create", { name: "Ada", settings: { seats: 6, level: "normal" } });
    expect(created.ok).toBe(true);
    expect((await a.call("room:start")).ok).toBe(true);
    await until(() => a.latest()?.stage === "playing");
    const view = a.latest()!.view!;
    expect(view.playerCount).toBe(6);
    expect(view.board.tiles).toHaveLength(30);
    expect(a.latest()!.seats.filter((x) => x.kind === "bot")).toHaveLength(5);
  });

  it("applies the host's table options and hides the balanced-dice deck", async () => {
    const { client } = await setup();
    const a = client();
    const created = await a.call<RoomConnection>("room:create", { name: "Ada", settings: { seats: 3, level: "normal" } });
    expect(created.ok).toBe(true);
    expect((await a.call("room:settings", { options: { vpToWin: 12, friendlyRobber: true, balancedDice: true } })).ok).toBe(true);
    // A partial patch keeps the other options; out-of-range values are clamped to the default.
    expect((await a.call("room:settings", { options: { vpToWin: 99 } })).ok).toBe(true);
    await until(() => a.latest()?.settings.options.vpToWin === 10);
    expect(a.latest()!.settings.options).toEqual({ vpToWin: 10, friendlyRobber: true, balancedDice: true, balancedMap: false });
    expect((await a.call("room:settings", { options: { vpToWin: 12 } })).ok).toBe(true);
    expect((await a.call("room:start")).ok).toBe(true);
    await until(() => a.latest()?.stage === "playing");
    const view = a.latest()!.view!;
    expect(view.options).toEqual({ vpToWin: 12, friendlyRobber: true, balancedDice: true, balancedMap: false });
    expect((view.diceDeck ?? []).every((c) => c === 0)).toBe(true);
  });

  it("resumes a seat with its token and rejects a wrong one", async () => {
    const { client } = await setup();
    const a = client();
    const created = await a.call<RoomConnection>("room:create", { name: "Ada", settings: {} });
    if (!created.ok) throw new Error("create failed");
    const c2 = client();
    expect((await c2.call("room:resume", { ...created.data.session, token: "nope" })).ok).toBe(false);
    const resumed = await c2.call<RoomConnection>("room:resume", created.data.session);
    expect(resumed.ok).toBe(true);
  });
});
