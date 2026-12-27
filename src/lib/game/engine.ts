import {
  LIVE_ROUNDS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PROMPTS,
  PROMPTS_PER_PLAYER,
  HOUSE_ID,
  HOUSE_NAME,
  MATURE_PROMPTS,
  MATURE_ROUND_THREE_TEMPLATES,
  MATURE_SAFETY_QUIPS,
  ROUND_THREE,
  ROUND_THREE_PROMPTS,
  ROUND_THREE_TEMPLATES,
  SAFETY_QUIPS,
  cleanAnswer,
} from "./content.ts";
import type {
  Accent,
  GameState,
  Matchup,
  Phase,
  Player,
  PublicMatchup,
  PublicPhase,
  PublicPlayer,
  PublicRoom,
  PublicRound,
  YouView,
} from "./types.ts";

const INTRO_MS = 4200;
const WRITE_MS = 110_000; // 80s + 30s extra submission time
const VOTE_MS = 18_000;
/** Longest the game waits for the host to finish reading before voting opens anyway. */
export const READ_FALLBACK_MS = 35_000;

function readingPhase(roundIndex: number, matchupIndex: number, now: number): Phase {
  return { name: "vote", roundIndex, matchupIndex, endsAt: now + READ_FALLBACK_MS, votesOpen: false };
}

export function votesAreOpen(phase: Phase): boolean {
  return phase.name === "vote" && phase.votesOpen !== false;
}
const REVEAL_MS = 6500;
const SCORE_MS = 7000;
const CONNECTED_MS = 10_000;

export type Result = { ok: true } | { ok: false; message: string };

type TimedPhase = Exclude<Phase, { name: "lobby" } | { name: "final" } | { name: "round3" }>;

function isTimed(phase: Phase): phase is TimedPhase {
  return phase.name !== "lobby" && phase.name !== "final" && phase.name !== "round3";
}

function shuffle<T>(items: T[]): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const left = next[i];
    const right = next[j];
    if (left === undefined || right === undefined) continue;
    next[i] = right;
    next[j] = left;
  }
  return next;
}

export function freshState(now: number): GameState {
  return {
    createdAt: now,
    phase: { name: "lobby" },
    players: [],
    rounds: [],
    usedPrompts: [],
  };
}

export function buildPairs(ids: string[]): [string, string][] {
  const n = ids.length;
  const target = (n * PROMPTS_PER_PLAYER) / 2;
  const need = Array<number>(n).fill(PROMPTS_PER_PLAYER);
  const used = Array.from({ length: n }, () => Array<number>(n).fill(0));
  const edges: [number, number][] = [];
  let guard = 0;
  while (edges.length < target && guard < 1000) {
    guard += 1;
    let best: [number, number] | null = null;
    let bestScore = Infinity;
    for (let a = 0; a < n; a += 1) {
      if ((need[a] ?? 0) <= 0) continue;
      for (let b = a + 1; b < n; b += 1) {
        if ((need[b] ?? 0) <= 0) continue;
        const times = used[a]?.[b] ?? 0;
        const score = times * 100 - ((need[a] ?? 0) + (need[b] ?? 0));
        if (score < bestScore) {
          bestScore = score;
          best = [a, b];
        }
      }
    }
    if (!best) break;
    const [a, b] = best;
    edges.push([a, b]);
    need[a] = (need[a] ?? 0) - 1;
    need[b] = (need[b] ?? 0) - 1;
    if (used[a] && used[b]) {
      used[a][b] = (used[a][b] ?? 0) + 1;
      used[b][a] = (used[b][a] ?? 0) + 1;
    }
  }
  if (edges.length !== target || need.some((left) => left !== 0)) {
    throw new Error(`Could not deal four prompts for ${n} players`);
  }
  return edges.map(([a, b]) => [ids[a] ?? "", ids[b] ?? ""]);
}

function orderMatchups(items: Matchup[]): Matchup[] {
  const pool = [...items];
  const ordered: Matchup[] = [];
  let last = new Set<string>();
  while (pool.length > 0) {
    let index = pool.findIndex((m) => !last.has(m.a.playerId) && !last.has(m.b.playerId));
    if (index < 0) index = pool.findIndex((m) => !last.has(m.a.playerId) || !last.has(m.b.playerId));
    if (index < 0) index = 0;
    const [picked] = pool.splice(index, 1);
    if (!picked) break;
    ordered.push(picked);
    last = new Set([picked.a.playerId, picked.b.playerId]);
  }
  return ordered;
}

function promptPool(state: GameState, roundIndex: number): string[] {
  if (state.mature) return MATURE_PROMPTS;
  return roundIndex >= 2 ? ROUND_THREE_PROMPTS : PROMPTS;
}

function takePrompts(state: GameState, count: number, roundIndex: number): string[] {
  const source = promptPool(state, roundIndex);
  let pool = source.filter((prompt) => !state.usedPrompts.includes(prompt));
  if (pool.length < count) pool = [...source];
  const picked = shuffle(pool).slice(0, count);
  while (picked.length < count) {
    const extra = source[picked.length % source.length];
    if (!extra) break;
    picked.push(extra);
  }
  for (const prompt of picked) state.usedPrompts.push(prompt);
  return picked;
}

function writingMs(state: GameState, roundIndex: number) {
  const n = state.players.length;
  if (roundIndex < 2 || n <= PROMPTS_PER_PLAYER) return WRITE_MS;
  return Math.round((WRITE_MS * n) / PROMPTS_PER_PLAYER);
}

function blankMatchup(state: GameState, id: string, prompt: string, a: string, b: string): Matchup {
  return {
    id,
    prompt,
    a: { playerId: a, text: a === HOUSE_ID ? houseAnswerFor(state) : "" },
    b: { playerId: b, text: b === HOUSE_ID ? houseAnswerFor(state) : "" },
    votes: {},
    scored: false,
    pointsA: 0,
    pointsB: 0,
  };
}

function houseAnswer() {
  return SAFETY_QUIPS[Math.floor(Math.random() * SAFETY_QUIPS.length)] ?? "A very confident pigeon";
}

function houseAnswerFor(state: GameState) {
  const pool = state.mature ? MATURE_SAFETY_QUIPS : SAFETY_QUIPS;
  return pool[Math.floor(Math.random() * pool.length)] ?? houseAnswer();
}

/**
 * Round 3: one prompt about each contestant, answered by every player.
 * Even counts pair those answers into head-to-heads about the same person.
 * Odd counts add one House answer per contestant so each subject still pairs evenly.
 */
function dealPersonalizedRound(state: GameState, roundIndex: number): Matchup[] {
  const players = state.players;
  const n = players.length;
  const templates = takeTemplates(state, n);
  const matchups: Matchup[] = [];
  for (let subject = 0; subject < n; subject += 1) {
    const name = players[subject]?.name ?? "Someone";
    const prompt = (templates[subject] ?? "{name}'s secret talent").replaceAll("{name}", name);
    const authors = shuffle(players.map((player) => player.id));
    if (n % 2 === 1) authors.push(HOUSE_ID);
    for (let i = 0; i + 1 < authors.length; i += 2) {
      let a = authors[i] ?? "";
      let b = authors[i + 1] ?? "";
      if (Math.random() < 0.5) [a, b] = [b, a];
      matchups.push(blankMatchup(state, `r${roundIndex}m${matchups.length}`, prompt, a, b));
    }
  }
  return matchups;
}

function takeTemplates(state: GameState, count: number): string[] {
  const source = state.mature ? MATURE_ROUND_THREE_TEMPLATES : ROUND_THREE_TEMPLATES;
  let pool = source.filter((prompt) => !state.usedPrompts.includes(prompt));
  if (pool.length < count) pool = [...source];
  const picked = shuffle(pool).slice(0, count);
  for (const prompt of picked) state.usedPrompts.push(prompt);
  return picked;
}

function dealRound(state: GameState, now: number) {
  const roundIndex = state.rounds.length;
  if (roundIndex >= 2) {
    state.rounds.push({ matchups: orderMatchups(dealPersonalizedRound(state, roundIndex)) });
    for (const player of state.players) player.writingLocked = false;
    state.phase = { name: "intro", roundIndex, endsAt: now + INTRO_MS };
    return;
  }
  const ids = state.players.map((player) => player.id);
  let pairs = shuffle(buildPairs(ids)).map(([a, b]) => (Math.random() < 0.5 ? [a, b] : [b, a])) as [
    string,
    string,
  ][];
  const prompts = takePrompts(state, pairs.length, roundIndex);
  const matchups: Matchup[] = pairs.map(([a, b], index) => ({
    id: `r${roundIndex}m${index}`,
    prompt: prompts[index] ?? "Say something",
    a: { playerId: a, text: "" },
    b: { playerId: b, text: "" },
    votes: {},
    scored: false,
    pointsA: 0,
    pointsB: 0,
  }));
  state.rounds.push({ matchups: orderMatchups(matchups) });
  for (const player of state.players) player.writingLocked = false;
  state.phase = { name: "intro", roundIndex, endsAt: now + INTRO_MS };
}

export function applyStart(state: GameState, now: number): Result {
  if (state.phase.name !== "lobby") return { ok: false, message: "The game already started." };
  if (state.players.length < MIN_PLAYERS) return { ok: false, message: "Need at least 2 phones." };
  if (state.players.length > MAX_PLAYERS) return { ok: false, message: "Too many phones." };
  dealRound(state, now);
  return { ok: true };
}

export function applyAddPlayer(state: GameState, player: Player): Result {
  if (state.phase.name !== "lobby") return { ok: false, message: "That game already started." };
  if (state.players.length >= MAX_PLAYERS) return { ok: false, message: "Room is full (8 phones)." };
  state.players.push(player);
  return { ok: true };
}

export function applyKick(state: GameState, playerId: string): Result {
  if (state.phase.name !== "lobby") {
    return { ok: false, message: "You can only remove someone before the game starts." };
  }
  const next = state.players.filter((player) => player.id !== playerId);
  if (next.length === state.players.length) return { ok: false, message: "That player isn't here." };
  state.players = next;
  return { ok: true };
}

export function applyMature(state: GameState, mature: boolean): Result {
  if (state.phase.name !== "lobby") return { ok: false, message: "Mature mode can only change in the lobby." };
  state.mature = mature;
  return { ok: true };
}

export function applyRematch(state: GameState): Result {
  state.phase = { name: "lobby" };
  state.rounds = [];
  state.usedPrompts = [];
  for (const player of state.players) {
    player.score = 0;
    player.writingLocked = false;
  }
  return { ok: true };
}

export function inbox(state: GameState, playerId: string) {
  if (state.phase.name !== "writing") return [];
  const round = state.rounds[state.phase.roundIndex];
  if (!round) return [];
  const cards: { matchupId: string; prompt: string; text: string }[] = [];
  for (const matchup of round.matchups) {
    if (matchup.a.playerId === playerId) {
      cards.push({ matchupId: matchup.id, prompt: matchup.prompt, text: matchup.a.text });
    } else if (matchup.b.playerId === playerId) {
      cards.push({ matchupId: matchup.id, prompt: matchup.prompt, text: matchup.b.text });
    }
  }
  return cards;
}

function writeEntries(
  state: GameState,
  playerId: string,
  entries: { matchupId: string; text: string }[],
): Result {
  if (state.phase.name !== "writing") return { ok: false, message: "Writing just closed." };
  const player = state.players.find((item) => item.id === playerId);
  if (!player) return { ok: false, message: "You're not in this room." };
  if (player.writingLocked) return { ok: true };
  const round = state.rounds[state.phase.roundIndex];
  if (!round) return { ok: false, message: "This round is missing." };
  for (const entry of entries) {
    const matchup = round.matchups.find((item) => item.id === entry.matchupId);
    if (!matchup) continue;
    const text = cleanAnswer(entry.text);
    if (matchup.a.playerId === playerId) matchup.a.text = text;
    else if (matchup.b.playerId === playerId) matchup.b.text = text;
  }
  return { ok: true };
}

export function applyDrafts(
  state: GameState,
  playerId: string,
  entries: { matchupId: string; text: string }[],
): Result {
  if (state.phase.name !== "writing") return { ok: true };
  return writeEntries(state, playerId, entries);
}

export function applyLock(
  state: GameState,
  playerId: string,
  entries: { matchupId: string; text: string }[],
  now: number,
): Result {
  const wrote = writeEntries(state, playerId, entries);
  if (!wrote.ok) return wrote;
  if (state.phase.name !== "writing") return { ok: false, message: "Writing just closed." };
  const cards = inbox(state, playerId);
  if (cards.length === 0 || cards.some((card) => !card.text.trim())) {
    return { ok: false, message: `Fill in all ${cards.length || PROMPTS_PER_PLAYER} first.` };
  }
  const player = state.players.find((item) => item.id === playerId);
  if (!player) return { ok: false, message: "You're not in this room." };
  player.writingLocked = true;
  if (state.players.every((item) => item.writingLocked) && state.phase.name === "writing") {
    state.phase.endsAt = Math.min(state.phase.endsAt, now + 800);
  }
  return { ok: true };
}

export function currentMatchup(state: GameState): Matchup | null {
  const phase = state.phase;
  if (phase.name !== "vote" && phase.name !== "reveal") return null;
  return state.rounds[phase.roundIndex]?.matchups[phase.matchupIndex] ?? null;
}

export function eligibleVoterIds(state: GameState, matchup: Matchup): string[] {
  const authors = new Set([matchup.a.playerId, matchup.b.playerId]);
  const outsiders = state.players.filter((player) => !authors.has(player.id)).map((player) => player.id);
  if (outsiders.length > 0) return outsiders;
  return state.players.map((player) => player.id);
}

export function tally(state: GameState, matchup: Matchup) {
  const voters = eligibleVoterIds(state, matchup);
  let votesA = 0;
  let votesB = 0;
  for (const id of voters) {
    if (matchup.votes[id] === "a") votesA += 1;
    else if (matchup.votes[id] === "b") votesB += 1;
  }
  const cast = votesA + votesB;
  return {
    votesA,
    votesB,
    voterTotal: voters.length,
    votedCount: cast,
    unanimous: cast >= 2 && (votesA === cast || votesB === cast),
    tie: cast > 0 && votesA === votesB,
  };
}

/** The host screen reports it has shown and finished reading both answers. */
export function applyOpenVotes(
  state: GameState,
  roundIndex: number,
  matchupIndex: number,
  now: number,
): Result {
  const phase = state.phase;
  if (phase.name !== "vote") return { ok: true };
  if (phase.roundIndex !== roundIndex || phase.matchupIndex !== matchupIndex) return { ok: true };
  if (phase.votesOpen === false) {
    phase.votesOpen = true;
    phase.endsAt = now + VOTE_MS;
  }
  return { ok: true };
}

export function applyVote(state: GameState, playerId: string, side: "a" | "b", now: number): Result {
  if (state.phase.name !== "vote") return { ok: false, message: "Voting just closed." };
  if (state.phase.votesOpen === false) {
    return { ok: false, message: "Hold on — voting opens after the host reads both answers." };
  }
  const matchup = currentMatchup(state);
  if (!matchup) return { ok: false, message: "Nothing to vote on." };
  const voters = eligibleVoterIds(state, matchup);
  if (!voters.includes(playerId)) return { ok: false, message: "You're in this one — no vote." };
  matchup.votes[playerId] = side;
  if (voters.every((id) => matchup.votes[id]) && state.phase.name === "vote") {
    // Everyone eligible has voted: stop the voting clock and reveal right away.
    const phase = state.phase;
    scoreMatchup(state);
    state.phase = {
      name: "reveal",
      roundIndex: phase.roundIndex,
      matchupIndex: phase.matchupIndex,
      endsAt: now + REVEAL_MS,
    };
  }
  return { ok: true };
}

function sealWriting(state: GameState) {
  if (state.phase.name !== "writing") return;
  const round = state.rounds[state.phase.roundIndex];
  if (!round) return;
  for (const matchup of round.matchups) {
    if (!matchup.a.text.trim()) matchup.a.text = "…";
    if (!matchup.b.text.trim()) matchup.b.text = "…";
  }
  for (const player of state.players) player.writingLocked = true;
}

function scoreMatchup(state: GameState) {
  if (state.phase.name !== "vote") return;
  const roundIndex = state.phase.roundIndex;
  const matchup = state.rounds[roundIndex]?.matchups[state.phase.matchupIndex];
  if (!matchup || matchup.scored) return;
  const counts = tally(state, matchup);
  const pointsPerVote = LIVE_ROUNDS[roundIndex]?.pointsPerVote ?? 100;
  let pointsA = counts.votesA * pointsPerVote;
  let pointsB = counts.votesB * pointsPerVote;
  if (counts.unanimous && counts.votesA === counts.votedCount) pointsA *= 2;
  if (counts.unanimous && counts.votesB === counts.votedCount) pointsB *= 2;
  matchup.pointsA = pointsA;
  matchup.pointsB = pointsB;
  matchup.scored = true;
  const authorA = state.players.find((player) => player.id === matchup.a.playerId);
  const authorB = state.players.find((player) => player.id === matchup.b.playerId);
  if (authorA) authorA.score += pointsA;
  if (authorB) authorB.score += pointsB;
}

function advanceOne(state: GameState, now: number): boolean {
  const phase = state.phase;
  if (!isTimed(phase) || now < phase.endsAt) return false;
  if (phase.name === "intro") {
    state.phase = {
      name: "writing",
      roundIndex: phase.roundIndex,
      endsAt: now + writingMs(state, phase.roundIndex),
    };
    return true;
  }
  if (phase.name === "writing") {
    sealWriting(state);
    const total = state.rounds[phase.roundIndex]?.matchups.length ?? 0;
    state.phase =
      total > 0
        ? readingPhase(phase.roundIndex, 0, now)
        : { name: "score", roundIndex: phase.roundIndex, endsAt: now + SCORE_MS };
    return true;
  }
  if (phase.name === "vote" && phase.votesOpen === false) {
    // Host never reported finishing the read (muted, blocked, failed, or gone):
    // open voting now and start the voting clock.
    phase.votesOpen = true;
    phase.endsAt = now + VOTE_MS;
    return true;
  }
  if (phase.name === "vote") {
    scoreMatchup(state);
    state.phase = {
      name: "reveal",
      roundIndex: phase.roundIndex,
      matchupIndex: phase.matchupIndex,
      endsAt: now + REVEAL_MS,
    };
    return true;
  }
  if (phase.name === "reveal") {
    const total = state.rounds[phase.roundIndex]?.matchups.length ?? 0;
    const next = phase.matchupIndex + 1;
    state.phase =
      next < total
        ? readingPhase(phase.roundIndex, next, now)
        : { name: "score", roundIndex: phase.roundIndex, endsAt: now + SCORE_MS };
    return true;
  }
  const nextRound = phase.roundIndex + 1;
  if (nextRound < LIVE_ROUNDS.length) dealRound(state, now);
  else state.phase = { name: "final" };
  return true;
}

export function tick(state: GameState, now: number) {
  for (let i = 0; i < 12; i += 1) {
    if (!advanceOne(state, now)) return;
  }
}

export function applyAdvance(state: GameState, now: number): Result {
  if (state.phase.name === "lobby") return { ok: false, message: "Start the game first." };
  // Votes reveal automatically once every eligible voter has voted, or when the voting timer ends.
  if (state.phase.name === "vote") return { ok: true };
  if (state.phase.name === "final") return { ok: false, message: "The show's over." };
  if (state.phase.name === "round3") {
    state.phase = { name: "final" };
    return { ok: true };
  }
  if (state.phase.name === "writing") sealWriting(state);
  state.phase.endsAt = now;
  tick(state, now);
  return { ok: true };
}

function playerName(state: GameState, playerId: string) {
  if (playerId === HOUSE_ID) return HOUSE_NAME;
  return state.players.find((player) => player.id === playerId)?.name ?? "Someone";
}

function readyFor(state: GameState, playerId: string) {
  if (state.phase.name === "writing") {
    return state.players.find((player) => player.id === playerId)?.writingLocked ?? false;
  }
  if (state.phase.name === "vote") {
    const matchup = currentMatchup(state);
    if (!matchup) return false;
    const voters = eligibleVoterIds(state, matchup);
    if (!voters.includes(playerId)) return true;
    return Boolean(matchup.votes[playerId]);
  }
  return false;
}

export function accentFor(phase: Phase): Accent {
  if (phase.name === "round3") return "purple";
  if (
    phase.name === "intro" ||
    phase.name === "writing" ||
    phase.name === "vote" ||
    phase.name === "reveal" ||
    phase.name === "score"
  ) {
    return LIVE_ROUNDS[phase.roundIndex]?.accent ?? "yellow";
  }
  return "yellow";
}

function publicRound(phase: Phase): PublicRound | null {
  if (phase.name === "round3") {
    return { ...ROUND_THREE, pointsPerVote: null };
  }
  if (
    phase.name === "intro" ||
    phase.name === "writing" ||
    phase.name === "vote" ||
    phase.name === "reveal" ||
    phase.name === "score"
  ) {
    const round = LIVE_ROUNDS[phase.roundIndex];
    if (!round) return null;
    return round;
  }
  return null;
}

function publicPhase(state: GameState): PublicPhase {
  const phase = state.phase;
  if (phase.name === "vote" || phase.name === "reveal") {
    const total = state.rounds[phase.roundIndex]?.matchups.length ?? 0;
    return { ...phase, matchupTotal: total };
  }
  return phase;
}

export function project(
  code: string,
  state: GameState,
  presence: Record<string, number>,
  now: number,
  viewer: { role: YouView["role"]; playerId: string | null; hostMismatch: boolean },
): { room: PublicRoom; you: YouView } {
  const roundDeltas = new Map<string, number>();
  if (state.phase.name === "score") {
    const round = state.rounds[state.phase.roundIndex];
    if (round) {
      for (const m of round.matchups) {
        if (!m.scored) continue;
        roundDeltas.set(m.a.playerId, (roundDeltas.get(m.a.playerId) ?? 0) + m.pointsA);
        roundDeltas.set(m.b.playerId, (roundDeltas.get(m.b.playerId) ?? 0) + m.pointsB);
      }
    }
  }
  const players: PublicPlayer[] = state.players.map((player) => ({
    ...(typeof player.avatar === "number" ? { avatar: player.avatar } : {}),
    id: player.id,
    name: player.name,
    score: player.score,
    ...(state.phase.name === "score" ? { roundDelta: roundDeltas.get(player.id) ?? 0 } : {}),
    connected: now - (presence[player.id] ?? 0) < CONNECTED_MS,
    ready: readyFor(state, player.id),
  }));
  const matchup = currentMatchup(state);
  const showNames = state.phase.name === "reveal";
  const showText = state.phase.name === "vote" || state.phase.name === "reveal";
  let publicMatchup: PublicMatchup | null = null;
  if (matchup && showText) {
    const counts = tally(state, matchup);
    publicMatchup = {
      prompt: matchup.prompt,
      aText: matchup.a.text || "…",
      bText: matchup.b.text || "…",
      aName: showNames ? playerName(state, matchup.a.playerId) : null,
      bName: showNames ? playerName(state, matchup.b.playerId) : null,
      votesA: counts.votesA,
      votesB: counts.votesB,
      votersA: showNames
        ? Object.entries(matchup.votes)
            .filter(([, side]) => side === "a")
            .map(([pid]) => playerName(state, pid))
        : [],
      votersB: showNames
        ? Object.entries(matchup.votes)
            .filter(([, side]) => side === "b")
            .map(([pid]) => playerName(state, pid))
        : [],
      pointsA: showNames ? matchup.pointsA : null,
      pointsB: showNames ? matchup.pointsB : null,
      unanimous: counts.unanimous,
      tie: counts.tie,
      voterTotal: counts.voterTotal,
      votedCount: counts.votedCount,
    };
  }
  const yourSide =
    viewer.playerId && matchup
      ? matchup.a.playerId === viewer.playerId
        ? "a"
        : matchup.b.playerId === viewer.playerId
          ? "b"
          : null
      : null;
  const voters = matchup ? eligibleVoterIds(state, matchup) : [];
  const canVote = votesAreOpen(state.phase) && !!viewer.playerId && voters.includes(viewer.playerId);
  const you: YouView = {
    role: viewer.role,
    playerId: viewer.playerId,
    hostMismatch: viewer.hostMismatch,
    prompts: viewer.playerId ? inbox(state, viewer.playerId) : [],
    canVote,
    sittingOut:
      state.phase.name === "vote" &&
      viewer.role === "player" &&
      !!viewer.playerId &&
      !voters.includes(viewer.playerId),
    yourSide: state.phase.name === "vote" || state.phase.name === "reveal" ? yourSide : null,
    yourVote:
      canVote && viewer.playerId && matchup ? (matchup.votes[viewer.playerId] ?? null) : null,
  };
  return {
    room: {
      code,
      mature: state.mature === true,
      accent: accentFor(state.phase),
      phase: publicPhase(state),
      players,
      round: publicRound(state.phase),
      matchup: publicMatchup,
    },
    you,
  };
}
