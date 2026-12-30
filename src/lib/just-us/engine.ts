import {
  MOST_LIKELY_PROMPTS,
  MOST_LIKELY_ROUNDS,
  READ_MY_MIND_PROMPTS,
  READ_MY_MIND_ROUNDS,
  pickPrompts,
} from "./prompts.ts";

export type JuMode = "most-likely" | "read-my-mind";
export type JuPhase =
  | "lobby"
  | "pick-mode"
  | "ml-answer"
  | "ml-reveal"
  | "rmm-write"
  | "rmm-guess"
  | "rmm-reveal"
  | "end";

export interface JuPlayer {
  id: string;
  name: string;
  avatar: number;
  joinedAt: number;
}

export interface JuRoundResult {
  prompt: string;
  /** Most Likely: player id each player picked. */
  picks?: Record<string, string>;
  /** Read My Mind: each player's own answer and their guess of the partner's answer. */
  answers?: Record<string, string>;
  guesses?: Record<string, string>;
  hits?: Record<string, boolean>;
  success: boolean;
}

export interface JuState {
  createdAt: number;
  players: JuPlayer[];
  phase: JuPhase;
  mode: JuMode | null;
  round: number;
  prompts: string[];
  used: Record<JuMode, string[]>;
  mlPicks: Record<string, string>;
  answers: Record<string, string>;
  guesses: Record<string, string>;
  history: JuRoundResult[];
  lastMode: JuMode | null;
}

export type JuResult = { ok: true } | { ok: false; message: string; rejoin?: boolean };

export function freshJuState(now: number): JuState {
  return {
    createdAt: now,
    players: [],
    phase: "lobby",
    mode: null,
    round: 0,
    prompts: [],
    used: { "most-likely": [], "read-my-mind": [] },
    mlPicks: {},
    answers: {},
    guesses: {},
    history: [],
    lastMode: null,
  };
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(a|an|the|to|of|and|my|your|is|it)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function lev(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n]!;
}

/** Generous "basically the same" check: ignores case, punctuation, small words, typos, and containment. */
export function answersMatch(guess: string, actual: string): boolean {
  const g = norm(guess);
  const a = norm(actual);
  if (!g || !a) return false;
  if (g === a) return true;
  const longer = Math.max(g.length, a.length);
  if (1 - lev(g, a) / longer >= 0.75) return true;
  const [short, long] = g.length <= a.length ? [g, a] : [a, g];
  if (short.length >= 4 && long.includes(short)) return true;
  const gw = new Set(g.split(" ").filter(Boolean));
  const aw = new Set(a.split(" ").filter(Boolean));
  const shared = [...gw].filter((w) => aw.has(w)).length;
  const union = new Set([...gw, ...aw]).size;
  return union > 0 && shared / union >= 0.6;
}

function startMode(state: JuState, mode: JuMode) {
  const bank = mode === "most-likely" ? MOST_LIKELY_PROMPTS : READ_MY_MIND_PROMPTS;
  const count = mode === "most-likely" ? MOST_LIKELY_ROUNDS : READ_MY_MIND_ROUNDS;
  let prompts = pickPrompts(bank, count, state.used[mode]);
  state.used[mode] = [...state.used[mode].filter((p) => !prompts.includes(p)), ...prompts];
  if (state.used[mode].length > bank.length - count) state.used[mode] = [...prompts];
  state.mode = mode;
  state.lastMode = mode;
  state.prompts = prompts;
  state.round = 0;
  state.history = [];
  state.mlPicks = {};
  state.answers = {};
  state.guesses = {};
  state.phase = mode === "most-likely" ? "ml-answer" : "rmm-write";
}

export function juAddPlayer(state: JuState, player: JuPlayer): JuResult {
  if (state.players.length >= 2) return { ok: false, message: "This room already has two players." };
  if (state.phase !== "lobby" && state.phase !== "pick-mode") {
    return { ok: false, message: "That game already started." };
  }
  state.players.push(player);
  if (state.players.length === 2 && state.phase === "lobby") state.phase = "pick-mode";
  return { ok: true };
}

export function juPickMode(state: JuState, playerId: string, mode: JuMode): JuResult {
  if (state.players[0]?.id !== playerId) return { ok: false, message: "The VIP (first player) picks the mode." };
  if (state.phase !== "pick-mode") return { ok: false, message: "The mode can't be picked right now." };
  if (state.players.length < 2) return { ok: false, message: "Waiting for your partner to join." };
  startMode(state, mode);
  return { ok: true };
}

export function juMlPick(state: JuState, playerId: string, targetId: string): JuResult {
  if (state.phase !== "ml-answer") return { ok: false, message: "Not picking right now." };
  if (!state.players.some((p) => p.id === playerId)) return { ok: false, message: "You're not in this room.", rejoin: true };
  if (!state.players.some((p) => p.id === targetId)) return { ok: false, message: "Pick one of the two of you." };
  state.mlPicks[playerId] = targetId;
  if (state.players.every((p) => state.mlPicks[p.id])) {
    const [a, b] = state.players;
    const success = state.mlPicks[a!.id] === state.mlPicks[b!.id];
    state.history.push({ prompt: state.prompts[state.round]!, picks: { ...state.mlPicks }, success });
    state.phase = "ml-reveal";
  }
  return { ok: true };
}

export function juAnswer(state: JuState, playerId: string, text: string): JuResult {
  if (state.phase !== "rmm-write") return { ok: false, message: "Not writing right now." };
  if (!state.players.some((p) => p.id === playerId)) return { ok: false, message: "You're not in this room.", rejoin: true };
  if (!text) return { ok: false, message: "Write an answer first." };
  state.answers[playerId] = text;
  if (state.players.every((p) => state.answers[p.id])) state.phase = "rmm-guess";
  return { ok: true };
}

export function juGuess(state: JuState, playerId: string, text: string): JuResult {
  if (state.phase !== "rmm-guess") return { ok: false, message: "Not guessing right now." };
  if (!state.players.some((p) => p.id === playerId)) return { ok: false, message: "You're not in this room.", rejoin: true };
  if (!text) return { ok: false, message: "Write a guess first." };
  state.guesses[playerId] = text;
  if (state.players.every((p) => state.guesses[p.id])) {
    const [a, b] = state.players;
    const hits: Record<string, boolean> = {};
    for (const p of state.players) {
      const other = p.id === a!.id ? b! : a!;
      hits[p.id] = answersMatch(state.guesses[p.id] ?? "", state.answers[other.id] ?? "");
    }
    const success = state.players.every((p) => hits[p.id]);
    state.history.push({
      prompt: state.prompts[state.round]!,
      answers: { ...state.answers },
      guesses: { ...state.guesses },
      hits,
      success,
    });
    state.phase = "rmm-reveal";
  }
  return { ok: true };
}

export function juNext(state: JuState): JuResult {
  if (state.phase !== "ml-reveal" && state.phase !== "rmm-reveal") {
    return { ok: false, message: "Nothing to advance yet." };
  }
  if (state.round + 1 >= state.prompts.length) {
    state.phase = "end";
    return { ok: true };
  }
  state.round += 1;
  state.mlPicks = {};
  state.answers = {};
  state.guesses = {};
  state.phase = state.mode === "most-likely" ? "ml-answer" : "rmm-write";
  return { ok: true };
}

export function juAgain(state: JuState, switchMode: boolean): JuResult {
  if (state.phase !== "end" && state.phase !== "pick-mode") return { ok: false, message: "Finish the game first." };
  if (switchMode || !state.mode) {
    state.phase = "pick-mode";
    state.mode = null;
    state.history = [];
    state.round = 0;
    return { ok: true };
  }
  startMode(state, state.mode);
  return { ok: true };
}

export interface JuPublicPlayer {
  id: string;
  name: string;
  avatar: number;
  vip: boolean;
}

export interface JuView {
  code: string;
  phase: JuPhase;
  mode: JuMode | null;
  lastMode: JuMode | null;
  round: number;
  totalRounds: number;
  prompt: string | null;
  players: JuPublicPlayer[];
  /** Which players have locked in this step (no contents). */
  done: Record<string, boolean>;
  reveal: JuRoundResult | null;
  history: JuRoundResult[];
  score: number;
  maxScore: number;
  percent: number;
  /** Your own locked-in entries, so your phone can show them. */
  mine: { pick?: string; answer?: string; guess?: string; partnerAnswer?: string } | null;
}

export function juScore(state: JuState): number {
  if (state.mode === "most-likely" || (!state.mode && state.lastMode === "most-likely")) {
    return state.history.filter((h) => h.success).length;
  }
  return state.history.reduce((sum, h) => sum + Object.values(h.hits ?? {}).filter(Boolean).length, 0);
}

export function projectJu(code: string, state: JuState, viewerId: string | null): JuView {
  const mode = state.mode ?? state.lastMode;
  const revealing = state.phase === "ml-reveal" || state.phase === "rmm-reveal" || state.phase === "end";
  const done: Record<string, boolean> = {};
  for (const p of state.players) {
    if (state.phase === "ml-answer") done[p.id] = Boolean(state.mlPicks[p.id]);
    else if (state.phase === "rmm-write") done[p.id] = Boolean(state.answers[p.id]);
    else if (state.phase === "rmm-guess") done[p.id] = Boolean(state.guesses[p.id]);
    else done[p.id] = false;
  }
  const score = juScore(state);
  const maxScore = mode === "read-my-mind" ? state.history.length * 2 : state.history.length;
  let mine: JuView["mine"] = null;
  if (viewerId) {
    mine = {};
    if (state.mlPicks[viewerId]) mine.pick = state.mlPicks[viewerId];
    if (state.answers[viewerId]) mine.answer = state.answers[viewerId];
    if (state.guesses[viewerId]) mine.guess = state.guesses[viewerId];
  }
  const inRound = ["ml-answer", "ml-reveal", "rmm-write", "rmm-guess", "rmm-reveal"].includes(state.phase);
  return {
    code,
    phase: state.phase,
    mode: state.mode,
    lastMode: state.lastMode,
    round: state.round,
    totalRounds: state.prompts.length,
    prompt: inRound ? (state.prompts[state.round] ?? null) : null,
    players: state.players.map((p, i) => ({ id: p.id, name: p.name, avatar: p.avatar, vip: i === 0 })),
    done,
    reveal: revealing && state.phase !== "end" ? (state.history[state.history.length - 1] ?? null) : null,
    history: state.phase === "end" ? state.history : [],
    score,
    maxScore,
    percent: maxScore ? Math.round((score / maxScore) * 100) : 0,
    mine,
  };
}
