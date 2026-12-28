export type Accent = "yellow" | "green" | "purple";

export type Phase =
  | { name: "lobby" }
  | { name: "intro"; roundIndex: number; endsAt: number }
  | { name: "writing"; roundIndex: number; endsAt: number }
  | {
      name: "vote";
      roundIndex: number;
      matchupIndex: number;
      endsAt: number;
      /** False while the host is still showing/reading the answers; voting is locked until true. */
      votesOpen?: boolean;
      /**
       * Answers revealed on the TV so far while the host reads: 0, 1 (A) or 2 (A and B).
       * Each answer is revealed once the host finishes reading it. Both show once voting opens.
       */
      shown?: number;
      /** When the host started reading this matchup (for fallback reveals). */
      readStartedAt?: number;
    }
  | { name: "reveal"; roundIndex: number; matchupIndex: number; endsAt: number }
  | { name: "score"; roundIndex: number; endsAt: number }
  | { name: "round3" }
  | { name: "final" };

export interface Player {
  id: string;
  name: string;
  score: number;
  joinedAt: number;
  writingLocked: boolean;
  /** Chosen character (0-7). Unset = automatic character by join order. */
  avatar?: number;
}

export interface Answer {
  playerId: string;
  text: string;
}

/** Final round: one answer about the featured contestant. */
export interface Choice {
  /** Entry id used by phones when writing this answer. */
  id: string;
  playerId: string;
  text: string;
}

export interface Matchup {
  id: string;
  prompt: string;
  a: Answer;
  b: Answer;
  votes: Record<string, "a" | "b">;
  /** Final round only: every answer about one contestant, shown together. */
  choices?: Choice[];
  /** Final round only: the contestant this prompt is about. */
  subjectId?: string;
  /** Final round only: each voter's picks (choice indexes). */
  picks?: Record<string, number[]>;
  /** Final round only: points and voters per choice, filled when scored. */
  choicePoints?: number[];
  choiceVoters?: string[][];
  scored: boolean;
  pointsA: number;
  pointsB: number;
}

export interface RoundState {
  matchups: Matchup[];
}

export interface GameState {
  createdAt: number;
  phase: Phase;
  players: Player[];
  rounds: RoundState[];
  usedPrompts: string[];
  /** Mature mode: edgier adult prompts. Default off. Set by the VIP in the lobby. */
  mature?: boolean;
  /** VIP pause: when set, the whole game is frozen at this server time. */
  pausedAt?: number;
}

export interface Secrets {
  hostToken: string;
  tokens: Record<string, string>;
}

export interface PublicPlayer {
  id: string;
  name: string;
  score: number;
  roundDelta?: number;
  connected: boolean;
  ready: boolean;
  avatar?: number;
}

export interface PublicMatchup {
  prompt: string;
  aText: string;
  bText: string;
  aName: string | null;
  bName: string | null;
  votesA: number;
  votesB: number;
  votersA?: string[];
  votersB?: string[];
  pointsA: number | null;
  pointsB: number | null;
  unanimous: boolean;
  tie: boolean;
  voterTotal: number;
  votedCount: number;
  /** Final round: all answers about one contestant, shown together. */
  choices?: PublicChoice[];
  /** Final round: how many answers each voter picks. */
  pickCount?: number;
  /** Final round: contestant the prompt is about. */
  subjectName?: string | null;
}

export interface PublicChoice {
  text: string;
  name: string | null;
  votes: number;
  voters: string[];
  points: number | null;
}

export interface PublicRound {
  title: string;
  kicker: string;
  detail: string;
  pointsPerVote: number | null;
  accent: Accent;
}

export type PublicPhase =
  | { name: "lobby" }
  | { name: "intro"; roundIndex: number; endsAt: number }
  | { name: "writing"; roundIndex: number; endsAt: number }
  | {
      name: "vote";
      roundIndex: number;
      matchupIndex: number;
      matchupTotal: number;
      endsAt: number;
      votesOpen?: boolean;
      shown?: number;
    }
  | { name: "reveal"; roundIndex: number; matchupIndex: number; matchupTotal: number; endsAt: number }
  | { name: "score"; roundIndex: number; endsAt: number }
  | { name: "round3" }
  | { name: "final" };

export interface PublicRoom {
  code: string;
  mature: boolean;
  accent: Accent;
  phase: PublicPhase;
  players: PublicPlayer[];
  round: PublicRound | null;
  matchup: PublicMatchup | null;
  /** True while the VIP has paused the game. */
  paused?: boolean;
  /** Server time the pause began (clocks freeze here while paused). */
  pausedAt?: number;
}

export interface YouView {
  role: "host" | "player" | "audience";
  playerId: string | null;
  hostMismatch: boolean;
  prompts: { matchupId: string; prompt: string; text: string }[];
  canVote: boolean;
  sittingOut: boolean;
  yourSide: "a" | "b" | null;
  yourVote: "a" | "b" | null;
  /** Final round: this player's submitted picks (choice indexes). */
  yourPicks?: number[];
  /** Final round: choice indexes this player wrote, which they can't vote for. */
  ownChoices?: number[];
  /** Final round: whether this player may vote on this presentation. */
  canPick?: boolean;
}

export type ClientResult =
  | { ok: true; serverNow: number; room: PublicRoom; you: YouView }
  | { ok: false; message: string; rejoin?: boolean };

export type Entry = { matchupId: string; text: string };

export type RoomAction =
  | { type: "join"; code: string; token: string; name: string; avatar?: number }
  | { type: "avatar"; code: string; token: string; avatar: number }
  | { type: "kick"; code: string; token: string; playerId: string }
  | { type: "start"; code: string; token: string }
  | { type: "drafts"; code: string; token: string; entries: Entry[] }
  | { type: "lock"; code: string; token: string; entries: Entry[] }
  | { type: "vote"; code: string; token: string; side: "a" | "b" }
  | { type: "pick"; code: string; token: string; picks: number[] }
  | { type: "advance"; code: string; token: string }
  | { type: "openVotes"; code: string; token: string; roundIndex: number; matchupIndex: number }
  | { type: "showAnswer"; code: string; token: string; roundIndex: number; matchupIndex: number; shown: number }
  | { type: "rematch"; code: string; token: string }
  | { type: "mature"; code: string; token: string; mature: boolean }
  | { type: "pause"; code: string; token: string; paused: boolean };

export type SyncInput = { code: string; token: string; as: "host" | "player" | "audience" };
