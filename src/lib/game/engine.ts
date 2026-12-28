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
  themeOf,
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

function readingPhase(roundIndex: number, matchupIndex: number, now: number, state?: GameState): Phase {
  const choices = state?.rounds[roundIndex]?.matchups[matchupIndex]?.choices?.length ?? 0;
  // Grouped final round can have up to 8 answers, so give the host longer before the fallback.
  const wait = choices > 2 ? Math.max(READ_FALLBACK_MS, 12_000 + choices * 6_000) : READ_FALLBACK_MS;
  return { name: "vote", roundIndex, matchupIndex, endsAt: now + wait, votesOpen: false, shown: 0, readStartedAt: now };
}

/** If the host never reports, reveal answer A, then answer B, this long after reading starts. */
export const READ_FALLBACK_SHOW_A_MS = 20_000;
export const READ_FALLBACK_SHOW_B_MS = 28_000;

/** How many answers are revealed on screen right now (0, 1 or 2). */
export function answersShown(phase: Phase): number {
  if (phase.name === "reveal") return 99;
  if (phase.name !== "vote") return 0;
  if (phase.votesOpen !== false) return 99;
  return phase.shown ?? 0;
}

/** The host screen reports it finished reading answer A (1) or answer B (2). */
export function applyShowAnswer(
  state: GameState,
  roundIndex: number,
  matchupIndex: number,
  shown: number,
): Result {
  const phase = state.phase;
  if (phase.name !== "vote" || phase.votesOpen !== false) return { ok: true };
  if (phase.roundIndex !== roundIndex || phase.matchupIndex !== matchupIndex) return { ok: true };
  if (shown > (phase.shown ?? 0)) phase.shown = shown;
  return { ok: true };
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

/** Themes already used by prompts dealt earlier in this game. */
function usedThemes(state: GameState): Set<string> {
  return new Set(state.usedPrompts.map((prompt) => themeOf(prompt)));
}

/**
 * Pick prompts whose themes haven't appeared yet in this game, so no two questions
 * feel alike. Only if every remaining theme is used up does it fall back to unused
 * prompts, and only then to the full pool.
 */
function pickThemed(state: GameState, source: string[], count: number): string[] {
  const themes = usedThemes(state);
  const fresh = shuffle(source.filter((prompt) => !state.usedPrompts.includes(prompt)));
  const picked: string[] = [];
  const chosenThemes = new Set<string>();
  for (const prompt of fresh) {
    if (picked.length >= count) break;
    const theme = themeOf(prompt);
    if (themes.has(theme) || chosenThemes.has(theme)) continue;
    picked.push(prompt);
    chosenThemes.add(theme);
  }
  for (const prompt of fresh) {
    if (picked.length >= count) break;
    if (!picked.includes(prompt)) picked.push(prompt);
  }
  for (const prompt of shuffle(source)) {
    if (picked.length >= count) break;
    if (!picked.includes(prompt)) picked.push(prompt);
  }
  return picked;
}

function takePrompts(state: GameState, count: number, roundIndex: number): string[] {
  const picked = pickThemed(state, promptPool(state, roundIndex), count);
  for (const prompt of picked) state.usedPrompts.push(prompt);
  return picked;
}

/** Final round: exactly 20 seconds per prompt. With N players each player writes N prompts. */
export const FINAL_WRITE_PER_PROMPT_MS = 20_000;

function writingMs(state: GameState, roundIndex: number) {
  // Rounds 1 and 2 keep the 110-second writing clock.
  if (roundIndex < 2) return WRITE_MS;
  // Final round: each player writes one prompt about every contestant, including themselves.
  return state.players.length * FINAL_WRITE_PER_PROMPT_MS;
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
 * Round 3: one prompt about each contestant, answered by every player,
 * including the contestant themselves (n answers per subject, shown together).
 * Everyone votes, including the featured contestant, but nobody can pick an answer they wrote.
 */
function dealPersonalizedRound(state: GameState, roundIndex: number): Matchup[] {
  const players = state.players;
  const n = players.length;
  const templates = takeTemplates(state, n);
  const matchups: Matchup[] = [];
  for (let subject = 0; subject < n; subject += 1) {
    const name = players[subject]?.name ?? "Someone";
    const prompt = (templates[subject] ?? "{name}'s secret talent").replaceAll("{name}", name);
    // Every player answers, including the featured contestant writing about themselves.
    const authors = shuffle(players.map((player) => player.id));
    const id = `r${roundIndex}m${matchups.length}`;
    const choices = authors.map((playerId, index) => ({
      id: `${id}c${index}`,
      playerId,
      text: playerId === HOUSE_ID ? houseAnswerFor(state) : "",
    }));
    const matchup = blankMatchup(state, id, prompt, choices[0]?.playerId ?? "", choices[1]?.playerId ?? "");
    matchup.choices = choices;
    matchup.subjectId = players[subject]?.id;
    matchup.picks = {};
    matchups.push(matchup);
  }
  return matchups;
}

/** Final round: how many answers each voter picks (top 2, or 1 when there are only two answers). */
export function pickCountFor(matchup: Matchup): number {
  const count = matchup.choices?.length ?? 2;
  return count <= 2 ? 1 : 2;
}

function takeTemplates(state: GameState, count: number): string[] {
  const source = state.mature ? MATURE_ROUND_THREE_TEMPLATES : ROUND_THREE_TEMPLATES;
  const picked = pickThemed(state, source, count);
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
    if (matchup.choices) {
      for (const choice of matchup.choices) {
        if (choice.playerId === playerId) cards.push({ matchupId: choice.id, prompt: matchup.prompt, text: choice.text });
      }
      continue;
    }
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
    const grouped = round.matchups.find((item) => item.choices?.some((choice) => choice.id === entry.matchupId));
    if (grouped?.choices) {
      const choice = grouped.choices.find((item) => item.id === entry.matchupId);
      if (choice && choice.playerId === playerId) choice.text = cleanAnswer(entry.text);
      continue;
    }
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
  // Final round: everyone votes, including the featured contestant. Authors just can't pick their own answer.
  if (matchup.choices) return state.players.map((player) => player.id);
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
    phase.shown = 2;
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
  if (matchup.choices) return { ok: false, message: "Pick your top answers instead." };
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
    if (matchup.choices) {
      for (const choice of matchup.choices) if (!choice.text.trim()) choice.text = "…";
      continue;
    }
    if (!matchup.a.text.trim()) matchup.a.text = "…";
    if (!matchup.b.text.trim()) matchup.b.text = "…";
  }
  for (const player of state.players) player.writingLocked = true;
}

function scoreChoices(state: GameState, matchup: Matchup, roundIndex: number) {
  const choices = matchup.choices ?? [];
  const picks = matchup.picks ?? {};
  const pointsPerVote = LIVE_ROUNDS[roundIndex]?.pointsPerVote ?? 300;
  const votersFor: string[][] = choices.map(() => []);
  for (const [voter, list] of Object.entries(picks)) {
    for (const index of list) if (votersFor[index]) votersFor[index]!.push(voter);
  }
  matchup.choiceVoters = votersFor.map((ids) => ids.map((id) => playerNameSafe(state, id)));
  matchup.choicePoints = votersFor.map((ids, index) => {
    const points = ids.length * pointsPerVote;
    const author = state.players.find((player) => player.id === choices[index]?.playerId);
    if (author) author.score += points;
    return points;
  });
  matchup.scored = true;
}

function playerNameSafe(state: GameState, playerId: string) {
  if (playerId === HOUSE_ID) return HOUSE_NAME;
  return state.players.find((player) => player.id === playerId)?.name ?? "Someone";
}

function groupedDone(state: GameState, matchup: Matchup): boolean {
  const voters = eligibleVoterIds(state, matchup);
  return voters.every((id) => matchup.picks?.[id]);
}

/** Final round: a voter submits their top picks (choice indexes). */
export function applyPick(state: GameState, playerId: string, picks: number[], now: number): Result {
  if (state.phase.name !== "vote") return { ok: false, message: "Voting just closed." };
  if (state.phase.votesOpen === false) {
    return { ok: false, message: "Hold on — voting opens after the host reads the answers." };
  }
  const matchup = currentMatchup(state);
  if (!matchup || !matchup.choices) return { ok: false, message: "Nothing to vote on." };
  if (!state.players.some((player) => player.id === playerId)) return { ok: false, message: "You're not in this room." };
  const need = pickCountFor(matchup);
  const unique = [...new Set(picks)];
  if (unique.length !== need) return { ok: false, message: need === 1 ? "Pick one answer." : "Pick your top 2 answers." };
  for (const index of unique) {
    const choice = matchup.choices[index];
    if (!choice) return { ok: false, message: "That answer isn't here." };
    if (choice.playerId === playerId) return { ok: false, message: "You can't vote for your own answer." };
  }
  matchup.picks = matchup.picks ?? {};
  matchup.picks[playerId] = unique;
  if (groupedDone(state, matchup) && state.phase.name === "vote") {
    const phase = state.phase;
    scoreMatchup(state);
    state.phase = { name: "reveal", roundIndex: phase.roundIndex, matchupIndex: phase.matchupIndex, endsAt: now + REVEAL_MS };
  }
  return { ok: true };
}

function scoreMatchup(state: GameState) {
  if (state.phase.name !== "vote") return;
  const roundIndex = state.phase.roundIndex;
  const matchup = state.rounds[roundIndex]?.matchups[state.phase.matchupIndex];
  if (!matchup || matchup.scored) return;
  if (matchup.choices) {
    scoreChoices(state, matchup, roundIndex);
    return;
  }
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
        ? readingPhase(phase.roundIndex, 0, now, state)
        : { name: "score", roundIndex: phase.roundIndex, endsAt: now + SCORE_MS };
    return true;
  }
  if (phase.name === "vote" && phase.votesOpen === false) {
    // Host never reported finishing the read (muted, blocked, failed, or gone):
    // open voting now and start the voting clock.
    phase.votesOpen = true;
    phase.shown = 2;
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
        ? readingPhase(phase.roundIndex, next, now, state)
        : { name: "score", roundIndex: phase.roundIndex, endsAt: now + SCORE_MS };
    return true;
  }
  const nextRound = phase.roundIndex + 1;
  if (nextRound < LIVE_ROUNDS.length) dealRound(state, now);
  else state.phase = { name: "final" };
  return true;
}

/** Host silent or stuck: reveal the answers one at a time before the fallback opens voting. */
function fallbackReveal(state: GameState, now: number) {
  const phase = state.phase;
  if (phase.name !== "vote" || phase.votesOpen !== false) return;
  const started = phase.readStartedAt ?? phase.endsAt - READ_FALLBACK_MS;
  const elapsed = now - started;
  const shown = phase.shown ?? 0;
  const matchup = currentMatchup(state);
  if (matchup?.choices) {
    // Grouped final round: reveal one more answer every few seconds if the host never reports.
    const total = matchup.choices.length;
    const due = Math.floor(Math.max(0, elapsed - 6_000) / 4_000);
    if (due > shown) phase.shown = Math.min(total, due);
    return;
  }
  if (elapsed >= READ_FALLBACK_SHOW_B_MS && shown < 2) phase.shown = 2;
  else if (elapsed >= READ_FALLBACK_SHOW_A_MS && shown < 1) phase.shown = 1;
}

export function isPaused(state: GameState): boolean {
  return typeof state.pausedAt === "number";
}

/** VIP pause/resume. Resuming shifts every deadline forward by the paused duration. */
export function applyPause(state: GameState, paused: boolean, now: number): Result {
  if (paused) {
    if (state.phase.name === "lobby") return { ok: false, message: "Start the game first." };
    if (!isPaused(state)) state.pausedAt = now;
    return { ok: true };
  }
  if (isPaused(state)) {
    const shift = Math.max(0, now - (state.pausedAt ?? now));
    const phase = state.phase as Phase & { endsAt?: number; readStartedAt?: number };
    if (typeof phase.endsAt === "number") phase.endsAt += shift;
    if (typeof phase.readStartedAt === "number") phase.readStartedAt += shift;
    delete state.pausedAt;
  }
  return { ok: true };
}

export function tick(state: GameState, now: number) {
  // Frozen while the VIP has paused: no timers, transitions, or fallback reveals.
  if (isPaused(state)) return;
  for (let i = 0; i < 12; i += 1) {
    fallbackReveal(state, now);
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
    if (matchup.choices) return Boolean(matchup.picks?.[playerId]);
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
  if (phase.name === "vote") {
    const total = state.rounds[phase.roundIndex]?.matchups.length ?? 0;
    const { readStartedAt: _readStartedAt, ...rest } = phase;
    return { ...rest, matchupTotal: total, shown: answersShown(phase) };
  }
  if (phase.name === "reveal") {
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
  const shownNow = answersShown(state.phase);
  const readingNow = state.phase.name === "vote" && state.phase.votesOpen === false;
  const hideA = readingNow && shownNow < 1 && viewer.role !== "host";
  const hideB = readingNow && shownNow < 2 && viewer.role !== "host";
  const showNames = state.phase.name === "reveal";
  const showText = state.phase.name === "vote" || state.phase.name === "reveal";
  let publicMatchup: PublicMatchup | null = null;
  if (matchup && showText) {
    const counts = tally(state, matchup);
    publicMatchup = {
      prompt: matchup.prompt,
      // While the host is reading, an answer stays hidden until it has been read.
      // Only the host screen gets the text early, because it has to read it aloud.
      aText: hideA ? "" : matchup.a.text || "…",
      bText: hideB ? "" : matchup.b.text || "…",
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
    if (matchup.choices) {
      const voters = eligibleVoterIds(state, matchup);
      publicMatchup.choices = matchup.choices.map((choice, index) => {
        const hidden = readingNow && shownNow < index + 1 && viewer.role !== "host";
        return {
          text: hidden ? "" : choice.text || "…",
          name: showNames ? playerName(state, choice.playerId) : null,
          votes: showNames ? (matchup.choiceVoters?.[index]?.length ?? 0) : 0,
          voters: showNames ? (matchup.choiceVoters?.[index] ?? []) : [],
          points: showNames ? (matchup.choicePoints?.[index] ?? 0) : null,
        };
      });
      publicMatchup.pickCount = pickCountFor(matchup);
      publicMatchup.subjectName = playerName(state, matchup.subjectId ?? "");
      publicMatchup.votedCount = voters.filter((id) => matchup.picks?.[id]).length;
      publicMatchup.voterTotal = voters.length;
    }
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
    // Kept through the reveal so the phone can confirm "You voted!" even when the last vote ends voting.
    yourVote:
      (state.phase.name === "vote" || state.phase.name === "reveal") && viewer.playerId && matchup
        ? (matchup.votes[viewer.playerId] ?? null)
        : null,
    yourPicks:
      (state.phase.name === "vote" || state.phase.name === "reveal") && viewer.playerId && matchup?.choices
        ? (matchup.picks?.[viewer.playerId] ?? [])
        : undefined,
    ownChoices:
      viewer.playerId && matchup?.choices
        ? matchup.choices.flatMap((choice, index) => (choice.playerId === viewer.playerId ? [index] : []))
        : undefined,
    canPick:
      votesAreOpen(state.phase) && !!viewer.playerId && !!matchup?.choices && !(matchup.picks?.[viewer.playerId]),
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
      paused: isPaused(state),
      ...(isPaused(state) ? { pausedAt: state.pausedAt } : {}),
    },
    you,
  };
}
