import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ANSWER_MAX, LIVE_ROUNDS, themeOf, MATURE_PROMPTS, MATURE_ROUND_THREE_TEMPLATES, PROMPTS, PROMPTS_PER_PLAYER, ROUND_THREE_PROMPTS, ROUND_THREE_TEMPLATES } from "./content.ts";
import {
  applyAdvance,
  applyLock,
  applyMature,
  applyDrafts,
  applyOpenVotes,
  applyPause,
  applyPick,
  pickCountFor,
  applyShowAnswer,
  READ_FALLBACK_MS,
  applyStart,
  applyVote,
  buildPairs,
  currentMatchup,
  eligibleVoterIds,
  freshState,
  inbox,
  project,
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
          if (matchup.choices) {
            const need = pickCountFor(matchup);
            const picks = matchup.choices.flatMap((choice, index) => (choice.playerId === id ? [] : [index])).slice(0, need);
            assert.equal(applyPick(state, id, picks, now).ok, true);
          } else {
            assert.equal(applyVote(state, id, "a", now).ok, true);
          }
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
        if (!matchup.choices) {
          // Every eligible voter picked A, so it's a unanimous sweep: voters x points x 2.
          assert.equal(matchup.pointsA, eligibleVoterIds(state, matchup).length * points * 2);
          assert.equal(matchup.pointsB, 0);
        }
        doubled.set(roundIndex, (doubled.get(roundIndex) ?? 0) + 1);
      }
      now = state.phase.endsAt;
      tick(state, now);
    }

    assert.deepEqual([...seenRounds].sort(), [0, 1, 2]);
    assert.equal(state.rounds.length, 3);
    assert.equal(doubled.get(0), 8);
    assert.equal(doubled.get(1), 8);
    // Grouped final round: one presentation per contestant.
    assert.equal(doubled.get(2), 4);
    assert.equal(state.phase.name, "final");
    const total = state.players.reduce((sum, player) => sum + player.score, 0);
    // Rounds 1 and 2 award 8 sweeps x 2 voters x points x 2 = 6400 + 12800.
    // Round 3 has 8 matchups too, but House answers can win points that no player receives.
    const earlyRounds = 8 * 2 * 100 * 2 + 8 * 2 * 200 * 2;
    assert.ok(total >= earlyRounds, `players kept rounds 1-2 points: ${total}`);
    assert.ok(total <= 19200, `total ${total}`);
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
    it(`gives every player one prompt about each contestant, including themselves, with ${count} players`, () => {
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
      // Final round writing time: exactly 20 seconds per prompt, N prompts per player.
      const expectedWrite = count * 20_000;
      assert.equal(writeMs, expectedWrite);

      const round = state.rounds[2];
      assert.ok(round);
      const names = state.players.map((player) => player.name);
      for (const player of state.players) {
        const cards = inbox(state, player.id);
        assert.equal(cards.length, count, player.name);
        // Everyone writes about every contestant, including themselves.
        assert.ok(cards.some((card) => card.prompt.includes(player.name)), `${player.name} missing own prompt`);
        const subjects = names.filter((name) => cards.some((card) => card.prompt.includes(name)));
        assert.equal(subjects.length, count, `${player.name} subjects ${cards.map((c) => c.prompt).join(" | ")}`);
  }
      const byPrompt = new Map<string, number>();
      let houseSides = 0;
      for (const matchup of round.matchups) {
        assert.notEqual(matchup.a.playerId, matchup.b.playerId);
        byPrompt.set(matchup.prompt, (byPrompt.get(matchup.prompt) ?? 0) + 1);
        for (const choice of matchup.choices ?? []) {
          if (choice.playerId === "__house__") {
            houseSides += 1;
            assert.ok(choice.text.trim());
          }
        }
      }
      assert.equal(byPrompt.size, count);
      const perSubject = [...byPrompt.values()];
      assert.ok(perSubject.every((value) => value === perSubject[0]));
      // Grouped final round: one presentation per contestant, all answers about them together.
      assert.equal(round.matchups.length, count);
      assert.equal(houseSides, 0);
      for (const matchup of round.matchups) {
        assert.equal(matchup.choices?.length, count);
        // The featured contestant wrote one of the answers and can still vote (just not for their own).
        assert.ok(matchup.choices?.some((choice) => choice.playerId === matchup.subjectId));
        assert.ok(eligibleVoterIds(state, matchup).includes(matchup.subjectId ?? ""));
      }
      // Every matchup has at least one eligible voter who is not an author.
      for (const matchup of round.matchups) {
        const voters = eligibleVoterIds(state, matchup);
        assert.ok(voters.length >= 1);
        // Everyone wrote an answer, and everyone still votes (never for their own answer).
        assert.equal(voters.length, count);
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

function toVote(state: GameState, now: number): number {
  applyStart(state, now);
  for (let step = 0; step < 20 && state.phase.name !== "vote"; step += 1) {
    if (state.phase.name === "writing") {
      for (const player of state.players) {
        const entries = inbox(state, player.id).map((card) => ({ matchupId: card.matchupId, text: player.name + " answer" }));
        applyLock(state, player.id, entries, now);
      }
    }
    if (!("endsAt" in state.phase)) break;
    now = state.phase.endsAt;
    tick(state, now);
  }
  assert.equal(state.phase.name, "vote");
  return now;
}

describe("answer limit", () => {
  it("keeps 65 characters and cuts anything longer", () => {
    assert.equal(ANSWER_MAX, 65);
    const state = room(3);
    let now = 1_000_000;
    applyStart(state, now);
    for (let step = 0; step < 5 && state.phase.name !== "writing"; step += 1) {
      if (!("endsAt" in state.phase)) break;
      now = state.phase.endsAt;
      tick(state, now);
    }
    assert.equal(state.phase.name, "writing");
    const player = state.players[0]!;
    const cards = inbox(state, player.id);
    const exactly = "x".repeat(65);
    const tooLong = "y".repeat(90);
    applyDrafts(state, player.id, [
      { matchupId: cards[0]!.matchupId, text: exactly },
      { matchupId: cards[1]!.matchupId, text: tooLong },
    ]);
    const after = inbox(state, player.id);
    assert.equal(after[0]!.text, exactly);
    assert.equal(after[1]!.text.length, 65);
  });
});

describe("sequential answer reveals", () => {
  it("reveals A then B as the host reads, hides unread answers from phones, and keeps voting locked", () => {
    const state = room(4);
    const now = toVote(state, 1_000_000);
    assert.equal(state.phase.name === "vote" && state.phase.votesOpen, false);
    const ri = state.phase.name === "vote" ? state.phase.roundIndex : 0;
    const mi = state.phase.name === "vote" ? state.phase.matchupIndex : 0;
    const shownOf = (role: "host" | "player") => {
      const view = project("ABCD", state, {}, now, {
        role,
        playerId: role === "player" ? state.players[0]!.id : null,
        hostMismatch: false,
      }).room;
      return { shown: view.phase.name === "vote" ? view.phase.shown : undefined, a: view.matchup?.aText ?? "", b: view.matchup?.bText ?? "" };
    };

    let phone = shownOf("player");
    assert.equal(phone.shown, 0);
    assert.equal(phone.a, "");
    assert.equal(phone.b, "");
    assert.ok(shownOf("host").a.length > 0, "host screen still gets the text to read aloud");

    const voter = eligibleVoterIds(state, currentMatchup(state)!)[0]!;
    assert.equal(applyVote(state, voter, "a", now).ok, false);

    applyShowAnswer(state, ri, mi, 1);
    phone = shownOf("player");
    assert.equal(phone.shown, 1);
    assert.ok(phone.a.length > 0);
    assert.equal(phone.b, "");
    assert.equal(applyVote(state, voter, "a", now).ok, false);

    // A stale report for another matchup never changes this one.
    applyShowAnswer(state, ri, mi + 1, 2);
    assert.equal(shownOf("player").shown, 1);

    applyShowAnswer(state, ri, mi, 2);
    phone = shownOf("player");
    assert.ok(phone.b.length > 0);
    assert.equal(state.phase.name === "vote" && state.phase.votesOpen, false, "voting stays locked until the host opens it");

    applyOpenVotes(state, ri, mi, now);
    assert.equal(state.phase.name === "vote" && state.phase.votesOpen, true);
    assert.equal(applyVote(state, voter, "a", now).ok, true);
  });

  it("reveals answers and opens voting on its own if the host never reports", () => {
    const state = room(4);
    const start = toVote(state, 1_000_000);
    const shownAt = (t: number) => {
      tick(state, t);
      return state.phase.name === "vote" ? (state.phase.votesOpen === false ? (state.phase.shown ?? 0) : 2) : -1;
    };
    assert.equal(shownAt(start + 5_000), 0);
    assert.equal(shownAt(start + 21_000), 1);
    assert.equal(shownAt(start + 29_000), 2);
    assert.equal(state.phase.name === "vote" && state.phase.votesOpen, false);
    tick(state, start + READ_FALLBACK_MS);
    assert.equal(state.phase.name, "vote");
    assert.equal(state.phase.name === "vote" && state.phase.votesOpen, true);
  });
});

describe("prompt themes", () => {
  for (const mature of [false, true]) {
    for (let count = 2; count <= 8; count += 1) {
      it("never repeats a theme in one game with " + count + " players, mature=" + mature, () => {
        for (let game = 0; game < 150; game += 1) {
          const state = room(count);
          state.mature = mature;
          let now = 1_000_000;
          applyStart(state, now);
          const guard = { steps: 0 };
          while (state.rounds.length < 3 && guard.steps < 2000) {
            guard.steps += 1;
            if (state.phase.name === "writing") {
              for (const player of state.players) {
                const entries = inbox(state, player.id).map((card) => ({ matchupId: card.matchupId, text: "ok" }));
                applyLock(state, player.id, entries, now);
              }
            }
            if (state.phase.name === "vote" && state.phase.votesOpen === false) {
              applyOpenVotes(state, state.phase.roundIndex, state.phase.matchupIndex, now);
            }
            if (state.phase.name === "vote") {
              const matchup = currentMatchup(state);
              if (matchup) {
                for (const id of eligibleVoterIds(state, matchup)) applyVote(state, id, "a", now);
              }
            }
            if (!("endsAt" in state.phase)) break;
            now = state.phase.endsAt + 1;
            tick(state, now);
          }
          assert.equal(state.rounds.length, 3);
          const themes: string[] = [];
          for (let r = 0; r < 3; r += 1) {
            const prompts = new Set(state.rounds[r]!.matchups.map((m) => m.prompt));
            for (const prompt of prompts) {
              // Round 3 prompts have a player's name filled in; map back to the template theme.
              let theme = themeOf(prompt);
              if (r === 2) {
                const templates = mature ? MATURE_ROUND_THREE_TEMPLATES : ROUND_THREE_TEMPLATES;
                const template = templates.find((t) => {
                  const [before, after] = t.split("{name}");
                  return prompt.startsWith(before ?? "") && prompt.endsWith(after ?? "");
                });
                assert.ok(template, "round 3 prompt matches a template: " + prompt);
                theme = themeOf(template!);
              }
              themes.push(theme);
            }
          }
          const expected = 2 * count + 2 * count + count;
          assert.equal(themes.length, expected, "distinct prompts per game");
          assert.equal(new Set(themes).size, themes.length, "themes: " + themes.join(","));
        }
      });
    }
  }
});

describe("VIP pause", () => {
  it("freezes timers and fallback reveals, then resumes where it left off", () => {
    const state = room(4);
    let now = 1_000_000;
    applyStart(state, now);
    now = (state.phase as { endsAt: number }).endsAt;
    tick(state, now);
    assert.equal(state.phase.name, "writing");
    const endsBefore = (state.phase as { endsAt: number }).endsAt;
    assert.equal(applyPause(state, true, now + 5_000).ok, true);
    assert.equal(state.pausedAt, now + 5_000);
    // Long pause: nothing advances, even far past the deadline.
    tick(state, endsBefore + 600_000);
    assert.equal(state.phase.name, "writing");
    assert.equal((state.phase as { endsAt: number }).endsAt, endsBefore);
    const view = project("ABCD", state, {}, now, { role: "host", playerId: null, hostMismatch: false });
    assert.equal(view.room.paused, true);
    const resumeAt = now + 5_000 + 30_000;
    assert.equal(applyPause(state, false, resumeAt).ok, true);
    assert.equal(state.pausedAt, undefined);
    assert.equal((state.phase as { endsAt: number }).endsAt, endsBefore + 30_000);
    tick(state, endsBefore + 29_000);
    assert.equal(state.phase.name, "writing");
    for (const player of state.players) {
      const entries = inbox(state, player.id).map((card) => ({ matchupId: card.matchupId, text: "ok" }));
      applyLock(state, player.id, entries, endsBefore + 29_500);
    }
    tick(state, endsBefore + 30_000);
    assert.equal(state.phase.name as string, "vote");
    // Pause during the host reading: fallback reveal is frozen too.
    const readStart = (state.phase as { readStartedAt?: number }).readStartedAt!;
    applyPause(state, true, readStart + 1_000);
    tick(state, readStart + 900_000);
    assert.equal(state.phase.name, "vote");
    assert.equal((state.phase as { votesOpen?: boolean }).votesOpen, false);
    assert.equal((state.phase as { shown?: number }).shown ?? 0, 0);
    applyPause(state, false, readStart + 901_000);
    assert.equal((state.phase as { readStartedAt?: number }).readStartedAt, readStart + 900_000);
    tick(state, readStart + 900_000 + READ_FALLBACK_MS);
    assert.equal((state.phase as { votesOpen?: boolean }).votesOpen, true);
  });
});
