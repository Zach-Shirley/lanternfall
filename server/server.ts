import { randomUUID } from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import { pathToFileURL } from "node:url";
import { Server, type Socket } from "socket.io";
import { botAction } from "../src/bots/bot";
import { apply, newGame, whoMustAct } from "../src/engine/game";
import { randomSeed } from "../src/engine/rng";
import type { Action, GameState } from "../src/engine/types";
import { viewFor } from "../src/engine/view";
import {
  cleanName,
  normalizeCode,
  normalizeSettings,
  type Ack,
  type ClientToServerEvents,
  type PlayerSession,
  type PublicSeat,
  type RoomConnection,
  type RoomSettings,
  type RoomSnapshot,
  type ServerToClientEvents,
  type SocketData
} from "../src/net/protocol";

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

interface SeatState {
  kind: "human" | "bot" | "empty";
  name: string;
  humanName: string | null;
  token: string | null;
  socketId: string | null;
  connected: boolean;
  isHost: boolean;
  takeoverAt: number | null;
  takeoverTimer: ReturnType<typeof setTimeout> | null;
}

interface Room {
  code: string;
  stage: "lobby" | "playing";
  settings: RoomSettings;
  seats: SeatState[];
  game: GameState | null;
  revision: number;
  actionTimer: ReturnType<typeof setTimeout> | null;
  idleTimer: ReturnType<typeof setTimeout> | null;
}

export interface ServerTiming {
  botDelayMs: number;
  disconnectGraceMs: number;
  /** A connected human who stalls this long has a bot act for them once. */
  turnTimeoutMs: number;
  emptyRoomMs: number;
}

const DEFAULT_TIMING: ServerTiming = {
  botDelayMs: 750,
  disconnectGraceMs: 45_000,
  turnTimeoutMs: 120_000,
  emptyRoomMs: 15 * 60_000
};

const MAX_SEATS = 6;
const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const BOT_NAMES = ["Wren", "Corvin", "Isolde", "Thane", "Maren", "Oriel", "Sable", "Fenwick"];
const DEFAULT_PORT = 4311;

class UserError extends Error {}

export function createLanternServer(httpServer: HttpServer = createHealthServer(), timing: Partial<ServerTiming> = {}) {
  const t: ServerTiming = { ...DEFAULT_TIMING, ...timing };
  const rooms = new Map<string, Room>();
  const origins = (process.env.CLIENT_ORIGINS ?? "http://127.0.0.1:4310,http://localhost:4310")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(httpServer, {
    cors: { origin: origins, methods: ["GET", "POST"] }
  });

  io.on("connection", (socket) => {
    socket.on("room:create", (payload, ack) =>
      guard(ack, () => {
        leaveRoom(socket);
        const room = createRoom(normalizeSettings(payload?.settings));
        rooms.set(room.code, room);
        const c = seatHuman(room, socket, 0, cleanName(payload?.name), true);
        ackOk(ack, c);
        broadcast(room);
      })
    );

    socket.on("room:join", (payload, ack) =>
      guard(ack, () => {
        const room = rooms.get(normalizeCode(payload?.code));
        if (!room) throw new UserError("No room has that code. Check it and try again.");
        const n = room.stage === "playing" ? room.game!.playerCount : room.settings.seats;
        const idx = [...Array(n).keys()];
        const seat = idx.find((s) => room.seats[s].kind === "empty") ?? (room.stage === "playing"
            // A bot seat, but one being kept for a player who dropped only if there's no other.
            ? (idx.find((s) => room.seats[s].kind === "bot" && !room.seats[s].token) ?? idx.find((s) => room.seats[s].kind === "bot"))
            : undefined);
        if (seat === undefined) throw new UserError("That room is full.");
        leaveRoom(socket);
        const c = seatHuman(room, socket, seat, cleanName(payload?.name), false);
        ackOk(ack, c);
        broadcast(room);
        pump(room);
      })
    );

    socket.on("room:resume", (session, ack) =>
      guard(ack, () => {
        const room = rooms.get(normalizeCode(session?.roomCode));
        const seatIndex = session?.seat;
        const seat = room && Number.isInteger(seatIndex) ? room.seats[seatIndex] : null;
        if (!room || !seat || !seat.token || seat.token !== session.token) throw new UserError("That game has ended or your seat was given away.");
        if (seat.socketId && seat.socketId !== socket.id) {
          const old = io.sockets.sockets.get(seat.socketId) as GameSocket | undefined;
          old?.emit("room:closed", "This seat was opened in another tab.");
          if (old) {
            old.data.session = undefined;
            old.leave(room.code);
          }
        }
        const current = socket.data.session;
        if (!current || current.roomCode !== room.code || current.seat !== seatIndex) leaveRoom(socket);
        clearTakeover(seat);
        seat.kind = "human";
        seat.name = seat.humanName ?? seat.name;
        seat.socketId = socket.id;
        seat.connected = true;
        socket.data.session = { roomCode: room.code, seat: seatIndex, token: seat.token };
        socket.join(room.code);
        cancelIdle(room);
        bump(room);
        ackOk(ack, { session: socket.data.session, snapshot: snapshot(room, seatIndex) });
        broadcast(room);
        pump(room);
      })
    );

    socket.on("room:settings", (settings, ack) =>
      withSeat(socket, ack, (room, seat) => {
        if (!room.seats[seat].isHost) throw new UserError("Only the host can change settings.");
        if (room.stage !== "lobby") throw new UserError("Settings are locked once the game starts.");
        const next = normalizeSettings(settings, room.settings);
        const humansBeyond = room.seats.slice(next.seats).some((s) => s.kind === "human");
        if (humansBeyond) throw new UserError("A player is sitting in a seat you'd remove.");
        room.settings = next;
        bump(room);
        ackOk(ack, null);
        broadcast(room);
      })
    );

    socket.on("room:start", (ack) =>
      withSeat(socket, ack, (room, seat) => {
        if (!room.seats[seat].isHost) throw new UserError("Only the host can start the game.");
        if (room.stage !== "lobby") throw new UserError("The game has already started.");
        startGame(room);
        ackOk(ack, null);
      })
    );

    socket.on("room:act", (action, ack) =>
      withSeat(socket, ack, (room, seat) => {
        if (!room.game || room.stage !== "playing") throw new UserError("The game has not started.");
        if (!action || typeof action !== "object" || typeof (action as Action).type !== "string") throw new UserError("Bad action.");
        const r = apply(room.game, { ...action, player: seat } as Action);
        if (!r.ok) throw new UserError(r.error);
        room.game = r.state;
        afterChange(room);
        ackOk(ack, null);
      })
    );

    socket.on("room:rematch", (ack) =>
      withSeat(socket, ack, (room, seat) => {
        if (!room.game || room.game.phase !== "over") throw new UserError("The game is not over.");
        if (!room.seats[seat].isHost) throw new UserError("Only the host can start a new game.");
        startGame(room);
        ackOk(ack, null);
      })
    );

    socket.on("room:leave", (ack) => {
      leaveRoom(socket);
      if (typeof ack === "function") ackOk(ack, null);
    });

    socket.on("disconnect", () => {
      const m = membership(socket);
      if (!m) return;
      const seat = m.room.seats[m.seat];
      seat.connected = false;
      seat.socketId = null;
      scheduleTakeover(m.room, m.seat);
      bump(m.room);
      broadcast(m.room);
      maybeIdle(m.room);
    });
  });

  /* ---------------------------------------------------------------- helpers */

  function createRoom(settings: RoomSettings): Room {
    let code = makeCode();
    while (rooms.has(code)) code = makeCode();
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    return {
      code,
      stage: "lobby",
      settings,
      seats: Array.from({ length: MAX_SEATS }, (_, i) => ({
        kind: "empty",
        name: names[i],
        humanName: null,
        token: null,
        socketId: null,
        connected: false,
        isHost: false,
        takeoverAt: null,
        takeoverTimer: null
      })),
      game: null,
      revision: 1,
      actionTimer: null,
      idleTimer: null
    };
  }

  function seatHuman(room: Room, socket: GameSocket, seatIndex: number, name: string, isHost: boolean): RoomConnection {
    const seat = room.seats[seatIndex];
    clearTakeover(seat);
    const taken = new Set(room.seats.filter((s, i) => i !== seatIndex && s.kind === "human").map((s) => s.name));
    let finalName = name;
    for (let k = 2; taken.has(finalName); k++) finalName = `${name} ${k}`;
    seat.kind = "human";
    seat.name = finalName;
    seat.humanName = finalName;
    seat.token = randomUUID();
    seat.socketId = socket.id;
    seat.connected = true;
    seat.isHost = isHost || !room.seats.some((s) => s.isHost);
    if (room.game) room.game.players[seatIndex].name = finalName;
    const session: PlayerSession = { roomCode: room.code, seat: seatIndex, token: seat.token };
    socket.data.session = session;
    socket.join(room.code);
    cancelIdle(room);
    bump(room);
    return { session, snapshot: snapshot(room, seatIndex) };
  }

  function membership(socket: GameSocket): { room: Room; seat: number } | null {
    const session = socket.data.session;
    if (!session) return null;
    const room = rooms.get(session.roomCode);
    const seat = room?.seats[session.seat];
    if (!room || !seat || seat.token !== session.token || seat.socketId !== socket.id) {
      socket.data.session = undefined;
      return null;
    }
    return { room, seat: session.seat };
  }

  function withSeat(socket: GameSocket, ack: Ack<null>, fn: (room: Room, seat: number) => void) {
    guard(ack, () => {
      const m = membership(socket);
      if (!m) throw new UserError("You are not in a room.");
      fn(m.room, m.seat);
    });
  }

  function guard<T>(ack: Ack<T>, fn: () => void) {
    try {
      fn();
    } catch (error) {
      const message = error instanceof UserError ? error.message : "Something went wrong with that action.";
      if (!(error instanceof UserError)) process.stderr.write(`${String(error)}\n`);
      if (typeof ack === "function") ackFail(ack, message);
    }
  }

  function leaveRoom(socket: GameSocket) {
    const m = membership(socket);
    if (!m) return;
    const { room, seat: i } = m;
    const seat = room.seats[i];
    socket.leave(room.code);
    socket.data.session = undefined;
    clearTakeover(seat);
    if (room.stage === "lobby") {
      freeSeat(room, i);
    } else {
      seat.kind = "bot";
      seat.token = null;
      seat.socketId = null;
      seat.connected = false;
      seat.humanName = null;
      seat.name = `${seat.name} (bot)`;
      if (room.game) room.game.players[i].name = seat.name;
      if (seat.isHost) passHost(room, i);
    }
    bump(room);
    if (!room.seats.some((s) => s.kind === "human")) {
      deleteRoom(room);
      return;
    }
    broadcast(room);
    pump(room);
  }

  function freeSeat(room: Room, i: number) {
    const seat = room.seats[i];
    const wasHost = seat.isHost;
    Object.assign(seat, { kind: "empty", token: null, socketId: null, connected: false, isHost: false, humanName: null });
    seat.name = botNameFor(room, i);
    if (wasHost) passHost(room, i);
  }

  function passHost(room: Room, from: number) {
    room.seats[from].isHost = false;
    const order = Array.from({ length: MAX_SEATS - 1 }, (_, k) => (from + k + 1) % MAX_SEATS);
    const next = order.find((s) => room.seats[s].kind === "human" && room.seats[s].connected) ?? order.find((s) => room.seats[s].kind === "human");
    if (next !== undefined) room.seats[next].isHost = true;
  }

  function botNameFor(room: Room, i: number) {
    const used = new Set(room.seats.map((s) => s.name));
    return BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${i + 1}`;
  }

  function scheduleTakeover(room: Room, i: number) {
    const seat = room.seats[i];
    clearTakeover(seat);
    seat.takeoverAt = Date.now() + t.disconnectGraceMs;
    seat.takeoverTimer = setTimeout(() => {
      seat.takeoverTimer = null;
      seat.takeoverAt = null;
      if (seat.connected || seat.kind !== "human") return;
      if (room.stage === "lobby") freeSeat(room, i);
      else {
        // Keep the token so the player can come back and reclaim the seat.
        seat.kind = "bot";
        seat.humanName = seat.humanName ?? seat.name;
        if (seat.isHost) passHost(room, i);
      }
      bump(room);
      broadcast(room);
      pump(room);
    }, t.disconnectGraceMs);
  }

  function clearTakeover(seat: SeatState) {
    if (seat.takeoverTimer) clearTimeout(seat.takeoverTimer);
    seat.takeoverTimer = null;
    seat.takeoverAt = null;
  }

  function startGame(room: Room) {
    const n = room.settings.seats;
    for (let i = 0; i < n; i++) {
      const seat = room.seats[i];
      if (seat.kind === "empty") {
        seat.kind = "bot";
        seat.name = botNameFor(room, i);
      }
    }
    room.stage = "playing";
    room.game = newGame({ names: room.seats.slice(0, n).map((s) => s.name), seed: randomSeed(), options: room.settings.options });
    afterChange(room);
  }

  function afterChange(room: Room) {
    bump(room);
    broadcast(room);
    pump(room);
  }

  /** Schedule the next automatic move: a bot's, or a nudge for a stalled human. */
  function pump(room: Room) {
    clearAction(room);
    const game = room.game;
    if (!game || room.stage !== "playing" || game.phase === "over") return;
    const botMove = nextBotMove(room, game, false);
    if (botMove) {
      scheduleAction(room, t.botDelayMs, () => runMove(room, botMove));
      return;
    }
    scheduleAction(room, t.turnTimeoutMs, () => {
      const g = room.game;
      if (!g) return;
      const nudge = nextBotMove(room, g, true);
      if (nudge) runMove(room, nudge);
    });
  }

  function nextBotMove(room: Room, game: GameState, includeHumans: boolean): Action | null {
    for (const p of whoMustAct(game)) {
      if (room.seats[p].kind === "human" && !includeHumans) continue;
      const a = botAction(game, p, room.settings.level);
      if (a) return a;
    }
    return null;
  }

  function runMove(room: Room, action: Action) {
    if (!room.game) return;
    const r = apply(room.game, action);
    if (r.ok) room.game = r.state;
    else {
      process.stderr.write(`bot move refused: ${action.type} ${r.error}\n`);
      const fb = room.game.phase === "main" || room.game.phase === "extraBuild" ? apply(room.game, { type: "endTurn", player: room.game.current }) : null;
      if (fb?.ok) room.game = fb.state;
      else return;
    }
    afterChange(room);
  }

  function scheduleAction(room: Room, delay: number, fn: () => void) {
    clearAction(room);
    room.actionTimer = setTimeout(() => {
      room.actionTimer = null;
      try {
        fn();
      } catch (error) {
        process.stderr.write(`automatic action failed: ${String(error)}\n`);
      }
    }, delay);
  }

  function clearAction(room: Room) {
    if (room.actionTimer) clearTimeout(room.actionTimer);
    room.actionTimer = null;
  }

  function maybeIdle(room: Room) {
    if (room.seats.some((s) => s.kind === "human" && s.connected)) return;
    cancelIdle(room);
    room.idleTimer = setTimeout(() => deleteRoom(room), t.emptyRoomMs);
  }

  function cancelIdle(room: Room) {
    if (room.idleTimer) clearTimeout(room.idleTimer);
    room.idleTimer = null;
  }

  function deleteRoom(room: Room) {
    clearAction(room);
    cancelIdle(room);
    for (const s of room.seats) clearTakeover(s);
    io.to(room.code).emit("room:closed", "The room was closed.");
    rooms.delete(room.code);
  }

  function bump(room: Room) {
    room.revision++;
  }

  function snapshot(room: Room, seat: number): RoomSnapshot {
    const n = room.stage === "playing" && room.game ? room.game.playerCount : room.settings.seats;
    return {
      code: room.code,
      stage: room.stage,
      you: seat,
      seats: room.seats.slice(0, n).map(
        (s): PublicSeat => ({
          name: s.name,
          kind: s.kind,
          connected: s.connected,
          botForHuman: s.kind === "bot" && s.token !== null,
          takeoverAt: s.takeoverAt,
          isHost: s.isHost
        })
      ),
      settings: room.settings,
      view: room.game ? viewFor(room.game, seat) : null,
      revision: room.revision
    };
  }

  /** Each human gets their own view: nobody is sent another seat's cards. */
  function broadcast(room: Room) {
    room.seats.forEach((seat, i) => {
      if (!seat.socketId) return;
      io.sockets.sockets.get(seat.socketId)?.emit("room:state", snapshot(room, i));
    });
  }

  return {
    io,
    httpServer,
    rooms,
    listen(port = Number(process.env.PORT) || DEFAULT_PORT, host = process.env.HOST || "127.0.0.1") {
      return new Promise<number>((resolve, reject) => {
        httpServer.once("error", reject);
        httpServer.listen(port, host, () => {
          httpServer.off("error", reject);
          const address = httpServer.address();
          resolve(typeof address === "object" && address ? address.port : port);
        });
      });
    },
    close() {
      for (const room of rooms.values()) {
        clearAction(room);
        cancelIdle(room);
        for (const s of room.seats) clearTakeover(s);
      }
      return new Promise<void>((resolve) => io.close(() => resolve()));
    }
  };
}

function createHealthServer() {
  return createServer((request, response) => {
    const headers = { "content-type": "application/json", "access-control-allow-origin": "*" };
    if (request.url === "/health" || request.url === "/") {
      response.writeHead(200, headers);
      response.end(JSON.stringify({ ok: true, service: "lanternfall" }));
      return;
    }
    response.writeHead(404, headers);
    response.end(JSON.stringify({ ok: false }));
  });
}

function makeCode() {
  return Array.from({ length: 5 }, () => ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)]).join("");
}

function ackOk<T>(ack: Ack<T>, data: T) {
  if (typeof ack === "function") ack({ ok: true, data });
}

function ackFail<T>(ack: Ack<T>, message: string) {
  if (typeof ack === "function") ack({ ok: false, message });
}

const isDirectRun = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isDirectRun) {
  const server = createLanternServer();
  const shutDown = () => server.close().finally(() => process.exit(0));
  process.once("SIGTERM", shutDown);
  process.once("SIGINT", shutDown);
  server
    .listen()
    .then((port) => process.stdout.write(`Hex Settlers server listening on ${process.env.HOST || "127.0.0.1"}:${port}\n`))
    .catch((error: unknown) => {
      process.stderr.write(`${String(error)}\n`);
      process.exitCode = 1;
    });
}
