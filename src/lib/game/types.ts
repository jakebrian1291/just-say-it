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

export interface Matchup {
  id: string;
  prompt: string;
  a: Answer;
  b: Answer;
  votes: Record<string, "a" | "b">;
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
  | { name: "vote"; roundIndex: number; matchupIndex: number; matchupTotal: number; endsAt: number; votesOpen?: boolean }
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
  | { type: "advance"; code: string; token: string }
  | { type: "openVotes"; code: string; token: string; roundIndex: number; matchupIndex: number }
  | { type: "rematch"; code: string; token: string }
  | { type: "mature"; code: string; token: string; mature: boolean };

export type SyncInput = { code: string; token: string; as: "host" | "player" | "audience" };
