import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { ROOM_ALPHABET, cleanCode, cleanName } from "./content.ts";
import {
  applyAddPlayer,
  applyAdvance,
  applyOpenVotes,
  applyPick,
  applyShowAnswer,
  applyDrafts,
  applyKick,
  applyLock,
  applyMature,
  applyPause,
  isPaused,
  applyRematch,
  applyStart,
  applyVote,
  freshState,
  project,
  tick,
} from "./engine.ts";
import type { ClientResult, Entry, GameState, RoomAction, Secrets, SyncInput } from "./types.ts";

const TTL_MS = 12 * 60 * 60 * 1000;
const TOKEN = /^[A-Za-z0-9-]{8,80}$/;

interface Loaded {
  code: string;
  version: number;
  state: GameState;
  secrets: Secrets;
  presence: Record<string, number>;
}

const globalRef = globalThis as typeof globalThis & { __jsiQueue?: Promise<unknown> };

function serial<T>(task: () => Promise<T>): Promise<T> {
  const prev = globalRef.__jsiQueue ?? Promise.resolve();
  const run = prev.then(task, task);
  globalRef.__jsiQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function asJson<T>(value: unknown): T {
  if (typeof value === "string") return JSON.parse(value) as T;
  return value as T;
}

function makeCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return [...bytes].map((byte) => ROOM_ALPHABET[byte % ROOM_ALPHABET.length] ?? "A").join("");
}

function makePlayerId() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `p${[...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

function parseEntries(raw: unknown): Entry[] | null {
  if (!Array.isArray(raw) || raw.length > 8) return null;
  const entries: Entry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const record = item as { matchupId?: unknown; text?: unknown };
    if (typeof record.matchupId !== "string" || record.matchupId.length > 40) return null;
    if (typeof record.text !== "string") return null;
    // Over-long pastes are accepted and cut to ANSWER_MAX by cleanAnswer.
    entries.push({ matchupId: record.matchupId, text: record.text.slice(0, 4000) });
  }
  return entries;
}

function validAvatar(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 8;
}

function parseAction(input: unknown): RoomAction | null {
  if (!input || typeof input !== "object") return null;
  const record = input as Record<string, unknown>;
  const code = cleanCode(typeof record.code === "string" ? record.code : "");
  const token = typeof record.token === "string" ? record.token : "";
  if (!code || !TOKEN.test(token)) return null;
  switch (record.type) {
    case "join":
      return typeof record.name === "string"
        ? {
            type: "join",
            code,
            token,
            name: record.name,
            ...(validAvatar(record.avatar) ? { avatar: record.avatar } : {}),
          }
        : null;
    case "avatar":
      return validAvatar(record.avatar) ? { type: "avatar", code, token, avatar: record.avatar } : null;
    case "kick":
      return typeof record.playerId === "string" && record.playerId.length < 40
        ? { type: "kick", code, token, playerId: record.playerId }
        : null;
    case "start":
      return { type: "start", code, token };
    case "drafts":
    case "lock": {
      const entries = parseEntries(record.entries);
      return entries ? { type: record.type, code, token, entries } : null;
    }
    case "vote":
      return record.side === "a" || record.side === "b" ? { type: "vote", code, token, side: record.side } : null;
    case "pick":
      return Array.isArray(record.picks) && record.picks.every((item) => typeof item === "number")
        ? { type: "pick", code, token, picks: record.picks as number[] }
        : null;
    case "advance":
      return { type: "advance", code, token };
    case "openVotes":
      return typeof record.roundIndex === "number" && typeof record.matchupIndex === "number"
        ? { type: "openVotes", code, token, roundIndex: record.roundIndex, matchupIndex: record.matchupIndex }
        : null;
    case "showAnswer":
      return typeof record.roundIndex === "number" &&
        typeof record.matchupIndex === "number" &&
        typeof record.shown === "number" &&
        Number.isInteger(record.shown) &&
        record.shown >= 1 &&
        record.shown <= 8
        ? {
            type: "showAnswer",
            code,
            token,
            roundIndex: record.roundIndex,
            matchupIndex: record.matchupIndex,
            shown: record.shown,
          }
        : null;
    case "rematch":
      return { type: "rematch", code, token };
    case "pause":
      return typeof record.paused === "boolean" ? { type: "pause", code, token, paused: record.paused } : null;
    case "mature":
      return typeof record.mature === "boolean" ? { type: "mature", code, token, mature: record.mature } : null;
    default:
      return null;
  }
}

function parseSync(input: unknown): SyncInput | null {
  if (!input || typeof input !== "object") return null;
  const record = input as Record<string, unknown>;
  const code = cleanCode(typeof record.code === "string" ? record.code : "");
  const token = typeof record.token === "string" ? record.token : "";
  const as = record.as;
  if (!code || (as !== "host" && as !== "player" && as !== "audience")) return null;
  if (as !== "audience" && token && !TOKEN.test(token)) return null;
  return { code, token, as };
}

async function load(code: string): Promise<Loaded | null> {
  const sql = await getSql();
  const rows = await sql<{
    code: string;
    version: number;
    state: unknown;
    secrets: unknown;
    presence: unknown;
  }>`select code, version, state, secrets, presence from just_say_it_rooms where code = ${code}`;
  const row = rows[0];
  if (!row) return null;
  const presence = asJson<Record<string, number>>(row.presence ?? {});
  return {
    code: row.code,
    version: Number(row.version),
    state: asJson<GameState>(row.state),
    secrets: asJson<Secrets>(row.secrets),
    presence: presence && typeof presence === "object" ? presence : {},
  };
}

async function save(room: Loaded): Promise<boolean> {
  const sql = await getSql();
  const rows = await sql<{ version: number }>`
    update just_say_it_rooms
    set state = ${JSON.stringify(room.state)}::jsonb,
        secrets = ${JSON.stringify(room.secrets)}::jsonb,
        version = version + 1,
        updated_at = now()
    where code = ${room.code} and version = ${room.version}
    returning version
  `;
  const next = rows[0];
  if (!next) return false;
  room.version = Number(next.version);
  return true;
}

async function touch(code: string, playerId: string, now: number) {
  const sql = await getSql();
  await sql`
    update just_say_it_rooms
    set presence = coalesce(presence, '{}'::jsonb) || ${JSON.stringify({ [playerId]: now })}::jsonb
    where code = ${code}
  `;
}

async function destroy(code: string) {
  const sql = await getSql();
  await sql`delete from just_say_it_rooms where code = ${code}`;
}

function viewerOf(room: Loaded, token: string, as: SyncInput["as"]) {
  if (as === "host") {
    if (token && token === room.secrets.hostToken) {
      return { role: "host" as const, playerId: null, hostMismatch: false };
    }
    return { role: "audience" as const, playerId: null, hostMismatch: Boolean(token) };
  }
  if (as === "player") {
    const playerId = token ? (room.secrets.tokens[token] ?? null) : null;
    if (!playerId) return null;
    return { role: "player" as const, playerId, hostMismatch: false };
  }
  return { role: "audience" as const, playerId: null, hostMismatch: false };
}

function present(room: Loaded, token: string, as: SyncInput["as"], now: number): ClientResult {
  const viewer = viewerOf(room, token, as);
  if (!viewer) return { ok: false, message: "You're not in this room.", rejoin: true };
  const view = project(room.code, room.state, room.presence, now, viewer);
  return { ok: true, serverNow: now, room: view.room, you: view.you };
}

async function commit(
  code: string,
  token: string,
  as: SyncInput["as"],
  change: (room: Loaded, now: number) => { ok: true } | { ok: false; message: string; rejoin?: boolean },
  allowWhilePaused = false,
): Promise<ClientResult> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const room = await load(code);
    if (!room) return { ok: false, message: "No room with that code.", rejoin: true };
    const now = Date.now();
    if (now - room.state.createdAt > TTL_MS) {
      await destroy(code);
      return { ok: false, message: "That room expired. Host a new one.", rejoin: true };
    }
    const beforeState = JSON.stringify(room.state);
    const beforeSecrets = JSON.stringify(room.secrets);
    tick(room.state, now);
    const changed =
      !allowWhilePaused && isPaused(room.state)
        ? ({ ok: false, message: "The game is paused. The VIP can resume it." } as const)
        : change(room, now);
    const stateMoved = JSON.stringify(room.state) !== beforeState;
    const secretsMoved = JSON.stringify(room.secrets) !== beforeSecrets;
    if (!changed.ok) {
      if (stateMoved || secretsMoved) {
        const stored = await save(room);
        if (!stored) continue;
      }
      return changed;
    }
    const playerId = as === "player" ? (room.secrets.tokens[token] ?? null) : null;
    if (playerId) {
      room.presence[playerId] = now;
      await touch(code, playerId, now);
    }
    if (stateMoved || secretsMoved || JSON.stringify(room.state) !== beforeState) {
      const stored = await save(room);
      if (!stored) continue;
    }
    // A VIP (first player) driving the show sends a player token on a host-style
    // action; answer them as the player they are, not as a host/audience screen.
    const presentAs: SyncInput["as"] =
      as === "host" && token !== room.secrets.hostToken && room.secrets.tokens[token] ? "player" : as;
    return present(room, token, presentAs, now);
  }
  return { ok: false, message: "The room is busy. Try again." };
}

function fail(message: string): ClientResult {
  return { ok: false, message };
}

export const createRoom = createServerFn({ method: "POST" }).handler(async () => {
  return serial(async () => {
    const sql = await getSql();
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const code = makeCode();
      const state = freshState(Date.now());
      const secrets: Secrets = { hostToken: crypto.randomUUID(), tokens: {} };
      try {
        await sql`
          insert into just_say_it_rooms (code, version, state, secrets, presence)
          values (
            ${code},
            1,
            ${JSON.stringify(state)}::jsonb,
            ${JSON.stringify(secrets)}::jsonb,
            '{}'::jsonb
          )
        `;
        return { ok: true as const, code, hostToken: secrets.hostToken };
      } catch {
        const existing = await sql`select code from just_say_it_rooms where code = ${code}`;
        if (existing.length === 0) return { ok: false as const, message: "Couldn't open a room. Try again." };
      }
    }
    return { ok: false as const, message: "Couldn't open a room. Try again." };
  });
});

export const syncRoom = createServerFn({ method: "POST" })
  .validator((input: unknown): SyncInput => {
    const parsed = parseSync(input);
    if (!parsed) throw new Error("That room code doesn't look right.");
    return parsed;
  })
  .handler(async ({ data }): Promise<ClientResult> => {
    try {
      return await serial(() =>
        commit(data.code, data.token, data.as, () => ({ ok: true }), true),
      );
    } catch (error) {
      console.error(error);
      return fail("Couldn't reach the room. Try again.");
    }
  });

export const roomAction = createServerFn({ method: "POST" })
  .validator((input: unknown): RoomAction => {
    const parsed = parseAction(input);
    if (!parsed) throw new Error("That didn't go through. Check the code and try again.");
    return parsed;
  })
  .handler(async ({ data }): Promise<ClientResult> => {
    try {
      return await serial(() => runAction(data));
    } catch (error) {
      console.error(error);
      return fail("Couldn't reach the room. Try again.");
    }
  });

async function runAction(action: RoomAction): Promise<ClientResult> {
  if (action.type === "join") {
    const name = cleanName(action.name);
    if (!name) return fail("Use letters or numbers, up to 14 characters.");
    return commit(action.code, action.token, "player", (room, now) => {
      const existing = room.secrets.tokens[action.token];
      if (existing) {
        const player = room.state.players.find((item) => item.id === existing);
        if (player) {
          if (room.state.phase.name === "lobby") player.name = name;
          return { ok: true };
        }
        delete room.secrets.tokens[action.token];
      }
      const player = {
        id: makePlayerId(),
        name,
        score: 0,
        joinedAt: now,
        writingLocked: false,
        ...(action.avatar !== undefined ? { avatar: action.avatar } : {}),
      };
      const added = applyAddPlayer(room.state, player);
      if (!added.ok) return added;
      room.secrets.tokens[action.token] = player.id;
      return { ok: true };
    });
  }

  if (action.type === "avatar") {
    return commit(action.code, action.token, "player", (room) => {
      const playerId = room.secrets.tokens[action.token];
      const player = room.state.players.find((item) => item.id === playerId);
      if (!player) return { ok: false, message: "You're not in this room.", rejoin: true };
      if (room.state.phase.name !== "lobby") return { ok: false, message: "Characters can only change in the lobby." };
      player.avatar = action.avatar;
      return { ok: true };
    });
  }

  if (action.type === "pick") {
    return commit(action.code, action.token, "player", (room, now) => {
      const playerId = room.secrets.tokens[action.token];
      if (!playerId) return { ok: false, message: "You're not in this room.", rejoin: true };
      return applyPick(room.state, playerId, action.picks, now);
    });
  }

  if (action.type === "drafts" || action.type === "lock" || action.type === "vote") {
    return commit(action.code, action.token, "player", (room, now) => {
      const playerId = room.secrets.tokens[action.token];
      if (!playerId) return { ok: false, message: "You're not in this room.", rejoin: true };
      if (action.type === "drafts") return applyDrafts(room.state, playerId, action.entries);
      if (action.type === "lock") return applyLock(room.state, playerId, action.entries, now);
      return applyVote(room.state, playerId, action.side, now);
    });
  }

  return commit(action.code, action.token, "host", (room, now) => {
    const isHost = room.secrets.hostToken === action.token;
    const actorId = room.secrets.tokens[action.token];
    const vipId = room.state.players[0]?.id;
    const isVip = Boolean(actorId && vipId && actorId === vipId);
    if (action.type === "kick") {
      if (!isHost) return { ok: false, message: "Only the host screen can do that." };
    } else if (!isHost && !isVip) {
      return { ok: false, message: "Only the host screen or the VIP (first player) can do that." };
    }
    if (action.type === "kick") {
      const kicked = applyKick(room.state, action.playerId);
      if (!kicked.ok) return kicked;
      for (const [token, playerId] of Object.entries(room.secrets.tokens)) {
        if (playerId === action.playerId) delete room.secrets.tokens[token];
      }
      return { ok: true };
    }
    if (action.type === "pause") {
      if (!isVip) return { ok: false, message: "Only the VIP (first player) can pause the game." };
      return applyPause(room.state, action.paused, now);
    }
    if (action.type === "start") return applyStart(room.state, now);
    if (action.type === "mature") return applyMature(room.state, action.mature);
    if (action.type === "advance") return applyAdvance(room.state, now);
    if (action.type === "openVotes") {
      if (!isHost) return { ok: false, message: "Only the host screen can do that." };
      return applyOpenVotes(room.state, action.roundIndex, action.matchupIndex, now);
    }
    if (action.type === "showAnswer") {
      if (!isHost) return { ok: false, message: "Only the host screen can do that." };
      return applyShowAnswer(room.state, action.roundIndex, action.matchupIndex, action.shown);
    }
    return applyRematch(room.state);
  }, action.type === "pause");
}
