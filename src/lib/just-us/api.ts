import { createServerFn } from "@tanstack/react-start";
import { ROOM_ALPHABET, cleanAnswer, cleanCode, cleanName } from "@/lib/game/content";
import {
  freshJuState,
  juAddPlayer,
  juAgain,
  juAnswer,
  juGuess,
  juMlPick,
  juNext,
  juPickMode,
  projectJu,
  type JuMode,
  type JuState,
  type JuView,
} from "./engine.ts";

const TTL_MS = 12 * 60 * 60 * 1000;
const TOKEN = /^[A-Za-z0-9-]{8,80}$/;

interface JuRoom {
  code: string;
  state: JuState;
  hostToken: string;
  tokens: Record<string, string>;
}

const g = globalThis as typeof globalThis & { __justUsRooms?: Map<string, JuRoom>; __justUsQueue?: Promise<unknown> };
const rooms = (g.__justUsRooms ??= new Map<string, JuRoom>());

function serial<T>(task: () => T): Promise<T> {
  const prev = g.__justUsQueue ?? Promise.resolve();
  const run = prev.then(task, task);
  g.__justUsQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function makeCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return [...bytes].map((b) => ROOM_ALPHABET[b % ROOM_ALPHABET.length] ?? "A").join("");
}

function makePlayerId() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return "u" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type JuClientResult =
  | { ok: true; room: JuView; role: "host" | "player" | "guest"; you: string | null }
  | { ok: false; message: string; rejoin?: boolean };

type JuAction =
  | { type: "join"; code: string; token: string; name: string; avatar: number }
  | { type: "avatar"; code: string; token: string; avatar: number }
  | { type: "mode"; code: string; token: string; mode: JuMode }
  | { type: "mlPick"; code: string; token: string; targetId: string }
  | { type: "answer"; code: string; token: string; text: string }
  | { type: "guess"; code: string; token: string; text: string }
  | { type: "next"; code: string; token: string }
  | { type: "again"; code: string; token: string; switchMode: boolean };

function validAvatar(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 8;
}

function parseAction(input: unknown): JuAction | null {
  if (!input || typeof input !== "object") return null;
  const r = input as Record<string, unknown>;
  const code = cleanCode(typeof r.code === "string" ? r.code : "");
  const token = typeof r.token === "string" ? r.token : "";
  if (!code || !TOKEN.test(token)) return null;
  switch (r.type) {
    case "join":
      return typeof r.name === "string" ? { type: "join", code, token, name: r.name, avatar: validAvatar(r.avatar) ? r.avatar : 0 } : null;
    case "avatar":
      return validAvatar(r.avatar) ? { type: "avatar", code, token, avatar: r.avatar } : null;
    case "mode":
      return r.mode === "most-likely" || r.mode === "read-my-mind" ? { type: "mode", code, token, mode: r.mode } : null;
    case "mlPick":
      return typeof r.targetId === "string" && r.targetId.length < 40 ? { type: "mlPick", code, token, targetId: r.targetId } : null;
    case "answer":
    case "guess":
      return typeof r.text === "string" ? { type: r.type, code, token, text: r.text.slice(0, 400) } : null;
    case "next":
      return { type: "next", code, token };
    case "again":
      return { type: "again", code, token, switchMode: r.switchMode === true };
    default:
      return null;
  }
}

function load(code: string): JuRoom | null {
  const room = rooms.get(code);
  if (!room) return null;
  if (Date.now() - room.state.createdAt > TTL_MS) {
    rooms.delete(code);
    return null;
  }
  return room;
}

function present(room: JuRoom, token: string, as: string): JuClientResult {
  if (as === "host" && token && token === room.hostToken) {
    return { ok: true, room: projectJu(room.code, room.state, null), role: "host", you: null };
  }
  const pid = token ? (room.tokens[token] ?? null) : null;
  if (as === "player") {
    if (!pid) return { ok: false, message: "You're not in this room.", rejoin: true };
    return { ok: true, room: projectJu(room.code, room.state, pid), role: "player", you: pid };
  }
  return { ok: true, room: projectJu(room.code, room.state, null), role: "guest", you: null };
}

export const juCreateRoom = createServerFn({ method: "POST" }).handler(async () => {
  return serial(() => {
    for (let i = 0; i < 20; i += 1) {
      const code = makeCode();
      if (rooms.has(code)) continue;
      const hostToken = crypto.randomUUID();
      rooms.set(code, { code, state: freshJuState(Date.now()), hostToken, tokens: {} });
      return { ok: true as const, code, hostToken };
    }
    return { ok: false as const, message: "Couldn't open a room. Try again." };
  });
});

export const juSync = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const r = (input ?? {}) as Record<string, unknown>;
    const code = cleanCode(typeof r.code === "string" ? r.code : "");
    const token = typeof r.token === "string" ? r.token : "";
    const as = r.as === "host" || r.as === "player" ? r.as : "guest";
    if (!code) throw new Error("That room code doesn't look right.");
    return { code, token, as };
  })
  .handler(async ({ data }): Promise<JuClientResult> => {
    return serial(() => {
      const room = load(data.code);
      if (!room) return { ok: false as const, message: "No Just Us room with that code.", rejoin: true };
      return present(room, data.token, data.as);
    });
  });

export const juAction = createServerFn({ method: "POST" })
  .validator((input: unknown): JuAction => {
    const parsed = parseAction(input);
    if (!parsed) throw new Error("That didn't go through. Try again.");
    return parsed;
  })
  .handler(async ({ data }): Promise<JuClientResult> => {
    return serial(() => {
      const room = load(data.code);
      if (!room) return { ok: false as const, message: "No Just Us room with that code.", rejoin: true };
      const state = room.state;
      if (data.type === "join") {
        const name = cleanName(data.name);
        if (!name) return { ok: false as const, message: "Use letters or numbers, up to 14 characters." };
        const existing = room.tokens[data.token];
        const player = existing ? state.players.find((p) => p.id === existing) : undefined;
        if (player) {
          if (state.phase === "lobby" || state.phase === "pick-mode") {
            player.name = name;
            player.avatar = data.avatar;
          }
          return present(room, data.token, "player");
        }
        const id = makePlayerId();
        const added = juAddPlayer(state, { id, name, avatar: data.avatar, joinedAt: Date.now() });
        if (!added.ok) return added;
        room.tokens[data.token] = id;
        return present(room, data.token, "player");
      }

      const pid = room.tokens[data.token] ?? null;
      const isHost = data.token === room.hostToken;
      const isVip = Boolean(pid && state.players[0]?.id === pid);

      if (data.type === "avatar") {
        const player = state.players.find((p) => p.id === pid);
        if (!player) return { ok: false as const, message: "You're not in this room.", rejoin: true };
        if (state.phase !== "lobby" && state.phase !== "pick-mode") return { ok: false as const, message: "Characters can only change before the game starts." };
        player.avatar = data.avatar;
        return present(room, data.token, "player");
      }

      if (data.type === "next" || data.type === "again") {
        if (!isHost && !isVip) return { ok: false as const, message: "Only the host screen or the VIP can do that." };
        const res = data.type === "next" ? juNext(state) : juAgain(state, data.switchMode);
        if (!res.ok) return res;
        return present(room, data.token, pid && !isHost ? "player" : "host");
      }

      if (!pid) return { ok: false as const, message: "You're not in this room.", rejoin: true };
      let res;
      if (data.type === "mode") res = juPickMode(state, pid, data.mode);
      else if (data.type === "mlPick") res = juMlPick(state, pid, data.targetId);
      else if (data.type === "answer") res = juAnswer(state, pid, cleanAnswer(data.text));
      else res = juGuess(state, pid, cleanAnswer(data.text));
      if (!res.ok) return res;
      return present(room, data.token, "player");
    });
  });
