import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LIVE_ROUNDS, MATURE_PROMPTS, MATURE_ROUND_THREE_TEMPLATES, PROMPTS, PROMPTS_PER_PLAYER, ROUND_THREE_PROMPTS } from "./content.ts";
import {
  applyAdvance,
  applyLock,
  applyMature,
  applyOpenVotes,
  applyStart,
  applyVote,
  buildPairs,
  currentMatchup,
  eligibleVoterIds,
  freshState,
  inbox,
  tick,
} from "./engine.ts";
import type { GameState, Player } from "./types.ts";

function players(n: number): Player[] {
  return Array.from({ length: n }, (_, index) => ({
    id: `p${index}`,
    name: `P${index}`,
    score: 0,
    joinedAt: index,
    writingLocked: false,
  }));
}

function room(n: number): GameState {
  const state = freshState(1_000_000);
  state.players = players(n);
  return state;
}

describe("pairings", () => {
  for (const count of [2, 3, 4, 5, 6, 7, 8]) {
    it(`deals 4 prompts each for ${count} players`, () => {
      const ids = players(count).map((player) => player.id);
      const edges = buildPairs(ids);
      assert.equal(edges.length, count * 2);
      const degree = new Map<string, number>();
      for (const [a, b] of edges) {
        assert.notEqual(a, b);
        degree.set(a, (degree.get(a) ?? 0) + 1);
        degree.set(b, (degree.get(b) ?? 0) + 1);
      }
      for (const id of ids) assert.equal(degree.get(id), PROMPTS_PER_PLAYER);
    });
  }
});

describe("full show", () => {
  it("keeps a dedicated harder pool for purple round 3", () => {
    assert.equal(LIVE_ROUNDS.length, 3);
    assert.equal(LIVE_ROUNDS[0]?.pointsPerVote, 100);
    assert.equal(LIVE_ROUNDS[0]?.accent, "yellow");
    assert.equal(LIVE_ROUNDS[1]?.pointsPerVote, 200);
    assert.equal(LIVE_ROUNDS[1]?.accent, "green");
    assert.equal(LIVE_ROUNDS[2]?.pointsPerVote, 300);
    assert.equal(LIVE_ROUNDS[2]?.accent, "purple");
    assert.ok(ROUND_THREE_PROMPTS.length >= 40);
    assert.equal(new Set(ROUND_THREE_PROMPTS).size, ROUND_THREE_PROMPTS.length);
    const early = new Set(PROMPTS);
    for (const prompt of ROUND_THREE_PROMPTS) {
      assert.equal(early.has(prompt), false);
      assert.ok(prompt.length > 0);
    }
  });

  it("plays yellow, green, and purple, then lands on the podium", () => {
    const state = room(4);
    let now = 1_000_000;
    assert.equal(applyStart(state, now).ok, true);
    const seenRounds = new Set<number>();
    const doubled = new Map<number, number>();

    for (let step = 0; step < 200 && state.phase.name !== "final"; step += 1) {
      if (state.phase.name === "intro" || state.phase.name === "writing" || state.phase.name === "vote" || state.phase.name === "reveal" || state.phase.name === "score") {
        seenRounds.add(state.phase.roundIndex);
      }
      if (state.phase.name === "writing") {
        const round = state.rounds[state.phase.roundIndex];
        assert.ok(round);
        if (state.phase.roundIndex < 2) {
          for (const matchup of round.matchups) assert.ok(PROMPTS.includes(matchup.prompt));
        } else {
          for (const matchup of round.matchups) {
            assert.ok(state.players.some((player) => matchup.prompt.includes(player.name)));
          }
        }
        for (const player of state.players) {
          if (player.writingLocked) continue;
          const entries = inbox(state, player.id).map((card, index) => ({
            matchupId: card.matchupId,
            text: `${player.name}-${index}`,
          }));
          assert.equal(entries.length, state.phase.roundIndex >= 2 ? state.players.length : 4);
          assert.equal(applyLock(state, player.id, entries, now).ok, true);
        }
      }
      if (state.phase.name === "vote") {
        if (state.phase.votesOpen === false) {
          applyOpenVotes(state, state.phase.roundIndex, state.phase.matchupIndex, now);
        }
        const matchup = currentMatchup(state);
        assert.ok(matchup);
        for (const id of eligibleVoterIds(state, matchup)) {
          assert.equal(applyVote(state, id, "a", now).ok, true);
        }
        // All eligible votes are in: voting stops and the reveal starts immediately.
        assert.equal(state.phase.name, "reveal");
      }
      if (state.phase.name === "round3" || state.phase.name === "lobby") break;
      if (state.phase.name === "reveal") {
        const matchup = currentMatchup(state);
        assert.ok(matchup);
        const roundIndex = state.phase.roundIndex;
        const points = LIVE_ROUNDS[roundIndex]?.pointsPerVote ?? 0;
        assert.equal(matchup.pointsA, 2 * points * 2);
        assert.equal(matchup.pointsB, 0);
        doubled.set(roundIndex, (doubled.get(roundIndex) ?? 0) + 1);
      }
      now = state.phase.endsAt;
      tick(state, now);
    }

    assert.deepEqual([...seenRounds].sort(), [0, 1, 2]);
    assert.equal(state.rounds.length, 3);
    assert.equal(doubled.get(0), 8);
    assert.equal(doubled.get(1), 8);
    assert.equal(doubled.get(2), 8);
    assert.equal(state.phase.name, "final");
    const total = state.players.reduce((sum, player) => sum + player.score, 0);
    assert.equal(total, 19200);
  });
});

describe("voting closes early", () => {
  function toVote(n: number) {
    const state = room(n);
    let now = 1_000_000;
    applyStart(state, now);
    for (let i = 0; i < 4 && state.phase.name !== "vote"; i += 1) {
      if (state.phase.name === "writing") {
        for (const player of state.players) {
          const entries = inbox(state, player.id).map((card) => ({ matchupId: card.matchupId, text: "x" }));
          applyLock(state, player.id, entries, now);
        }
      }
      if (state.phase.name !== "intro" && state.phase.name !== "writing") break;
      now = state.phase.endsAt;
      tick(state, now);
    }
    assert.equal(state.phase.name, "vote");
    if (state.phase.name === "vote") applyOpenVotes(state, state.phase.roundIndex, state.phase.matchupIndex, now);
    return { state, now };
  }

  for (const n of [2, 3, 5]) {
    it("reveals as soon as every eligible voter votes with " + n + " players", () => {
      const { state, now } = toVote(n);
      const matchup = currentMatchup(state)!;
      const voters = eligibleVoterIds(state, matchup);
      voters.forEach((id, index) => {
        applyVote(state, id, index % 2 === 0 ? "a" : "b", now + 100);
        if (index < voters.length - 1) assert.equal(state.phase.name, "vote");
      });
      assert.equal(state.phase.name, "reveal");
      assert.equal(matchup.scored, true);
    });
  }
});

describe("personalized round 3", () => {
  for (const count of [2, 3, 4, 5, 6, 7, 8]) {
    it(`gives every player one prompt about each contestant with ${count} players`, () => {
      const state = room(count);
      let now = 1_000_000;
      applyStart(state, now);
      // Finish rounds 1 and 2.
      for (let step = 0; step < 400; step += 1) {
        if (state.phase.name === "writing" && state.phase.roundIndex === 2) break;
        if (state.phase.name === "writing") {
          for (const player of state.players) {
            const entries = inbox(state, player.id).map((card) => ({ matchupId: card.matchupId, text: "ok" }));
            assert.equal(entries.length, 4);
            applyLock(state, player.id, entries, now);
          }
        }
        if (state.phase.name === "vote" && state.phase.votesOpen === false) {
          applyOpenVotes(state, state.phase.roundIndex, state.phase.matchupIndex, now);
        }
        if (state.phase.name === "final") break;
        if (!("endsAt" in state.phase)) break;
        now = state.phase.endsAt;
        tick(state, now);
      }
      assert.equal(state.phase.name, "writing");
      if (state.phase.name !== "writing") return;
      assert.equal(state.phase.roundIndex, 2);
      const writeMs = state.phase.endsAt - now;
      const expectedWrite = count <= 4 ? 110_000 : Math.round((110_000 * count) / 4);
      assert.equal(writeMs, expectedWrite);

      const round = state.rounds[2];
      assert.ok(round);
      const names = state.players.map((player) => player.name);
      for (const player of state.players) {
        const cards = inbox(state, player.id);
        assert.equal(cards.length, count, player.name);
        const subjects = names.filter((name) => cards.some((card) => card.prompt.includes(name)));
        assert.equal(subjects.length, count, `${player.name} subjects ${cards.map((c) => c.prompt).join(" | ")}`);
      }
      const byPrompt = new Map<string, number>();
      let houseSides = 0;
      for (const matchup of round.matchups) {
        assert.notEqual(matchup.a.playerId, matchup.b.playerId);
        byPrompt.set(matchup.prompt, (byPrompt.get(matchup.prompt) ?? 0) + 1);
        if (matchup.a.playerId === "__house__") {
          houseSides += 1;
          assert.ok(matchup.a.text.trim());
        }
        if (matchup.b.playerId === "__house__") {
          houseSides += 1;
          assert.ok(matchup.b.text.trim());
        }
      }
      assert.equal(byPrompt.size, count);
      const perSubject = [...byPrompt.values()];
      assert.ok(perSubject.every((value) => value === perSubject[0]));
      if (count % 2 === 0) {
        assert.equal(houseSides, 0);
        assert.equal(round.matchups.length, (count * count) / 2);
      } else {
        assert.equal(houseSides, count);
        assert.equal(round.matchups.length, (count * (count + 1)) / 2);
      }

      // Lock requires every personalized prompt.
      const first = state.players[0]!;
      const cards = inbox(state, first.id);
      const partial = cards.slice(1).map((card) => ({ matchupId: card.matchupId, text: "nope" }));
      const locked = applyLock(state, first.id, partial, now);
      assert.equal(locked.ok, false);
    });
  }
});

describe("mature mode", () => {
  it("defaults off and only the lobby can change it", () => {
    const state = room(3);
    assert.equal(state.mature === true, false);
    assert.equal(applyMature(state, true).ok, true);
    assert.equal(state.mature, true);
    applyStart(state, 1_000_000);
    assert.equal(applyMature(state, false).ok, false);
    assert.equal(state.mature, true);
  });

  it("uses mature prompts in every round when mature mode is on", () => {
    const state = room(4);
    applyMature(state, true);
    let now = 1_000_000;
    applyStart(state, now);
    const seen = new Set<number>();
    for (let step = 0; step < 500 && state.phase.name !== "final"; step += 1) {
      if (state.phase.name === "writing") {
        seen.add(state.phase.roundIndex);
        const round = state.rounds[state.phase.roundIndex]!;
        for (const matchup of round.matchups) {
          if (state.phase.roundIndex < 2) assert.ok(MATURE_PROMPTS.includes(matchup.prompt), matchup.prompt);
          else {
            const ok = MATURE_ROUND_THREE_TEMPLATES.some((template) =>
              state.players.some((player) => matchup.prompt === template.replaceAll("{name}", player.name)),
            );
            assert.ok(ok, matchup.prompt);
          }
        }
        for (const player of state.players) {
          const entries = inbox(state, player.id).map((card) => ({ matchupId: card.matchupId, text: "ok" }));
          applyLock(state, player.id, entries, now);
        }
      }
      if (state.phase.name === "vote" && state.phase.votesOpen === false) {
        applyOpenVotes(state, state.phase.roundIndex, state.phase.matchupIndex, now);
      }
      if (!("endsAt" in state.phase)) break;
      now = state.phase.endsAt;
      tick(state, now);
    }
    assert.deepEqual([...seen].sort(), [0, 1, 2]);
  });
});
