import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { VOTE_CUES, hostBeatKey, hostJoinLine, hostScript, nextVoteCue, pickHostVoice, resetVoteCues } from "./host-voice.ts";
import type { PublicRoom } from "./types.ts";

function room(overrides: Partial<PublicRoom> = {}): PublicRoom {
  return {
    mature: false,
    code: "ABCD",
    accent: "yellow",
    phase: { name: "lobby" },
    players: [
      { id: "p1", name: "Alex", score: 800, connected: true, ready: true },
      { id: "p2", name: "Sam", score: 1200, connected: true, ready: true },
    ],
    round: {
      title: "Round 1",
      kicker: "YELLOW",
      detail: "Four prompts. 100 points per vote.",
      pointsPerVote: 100,
      accent: "yellow",
    },
    matchup: null,
    ...overrides,
  };
}

describe("host voice", () => {
  it("welcomes players by name in classic Schmitty style", () => {
    const line = hostJoinLine("Heather", "classic");
    assert.match(line, /Heather/);
  });

  it("reads the prompt and both answers on vote", () => {
    const script = hostScript(
      room({
        phase: { name: "vote", roundIndex: 0, matchupIndex: 0, matchupTotal: 4, endsAt: 1 },
        matchup: {
          prompt: "A terrible Wi-Fi name",
          aText: "FBI Van 4",
          bText: "Ask Your Mom",
          aName: null,
          bName: null,
          votesA: 0,
          votesB: 0,
          pointsA: null,
          pointsB: null,
          unanimous: false,
          tie: false,
          voterTotal: 2,
          votedCount: 0,
        },
      }),
      "classic",
    );
    assert.equal(script[0], "A terrible Wi-Fi name");
    assert.match(script[1] ?? "", /FBI Van 4/);
    assert.match(script[2] ?? "", /Ask Your Mom/);
  });

  it("says nothing after a matchup is revealed and points are awarded", () => {
    const sweepRoom = room({
      phase: { name: "reveal", roundIndex: 0, matchupIndex: 1, matchupTotal: 4, endsAt: 1 },
      matchup: {
        prompt: "A slogan",
        aText: "A",
        bText: "B",
        aName: "Alex",
        bName: "Sam",
        votesA: 2,
        votesB: 0,
        pointsA: 400,
        pointsB: 0,
        unanimous: true,
        tie: false,
        voterTotal: 2,
        votedCount: 2,
      },
    });
    assert.deepEqual(hostScript(sweepRoom, "classic"), []);
    assert.deepEqual(hostScript(sweepRoom, "bombastic"), []);
    const normal = {
      ...sweepRoom,
      matchup: { ...sweepRoom.matchup!, votesA: 1, votesB: 1, pointsA: 100, pointsB: 100, unanimous: false, tie: true },
    };
    assert.deepEqual(hostScript(normal, "classic"), []);
    assert.deepEqual(hostScript(normal, "bombastic"), []);
  });

  it("names the podium winner", () => {
    const script = hostScript(room({ phase: { name: "final" } }), "classic");
    assert.match(script[0] ?? "", /Sam wins Just Say It|Crown Sam/);
    assert.match(script[0] ?? "", /1200/);
  });

  it("changes the beat when the matchup changes", () => {
    const vote = room({
      phase: { name: "vote", roundIndex: 0, matchupIndex: 0, matchupTotal: 4, endsAt: 1 },
      matchup: {
        prompt: "One",
        aText: "A",
        bText: "B",
        aName: null,
        bName: null,
        votesA: 0,
        votesB: 0,
        pointsA: null,
        pointsB: null,
        unanimous: false,
        tie: false,
        voterTotal: 2,
        votedCount: 0,
      },
    });
    const next = {
      ...vote,
      phase: { name: "vote" as const, roundIndex: 0, matchupIndex: 1, matchupTotal: 4, endsAt: 2 },
      matchup: vote.matchup ? { ...vote.matchup, prompt: "Two" } : null,
    };
    assert.notEqual(hostBeatKey(vote), hostBeatKey(next));
  });

  it("prefers a clear English voice", () => {
    const picked = pickHostVoice([
      { name: "Bad News", lang: "en-US", default: false, localService: true, voiceURI: "bad" },
      { name: "Google US English", lang: "en-US", default: true, localService: false, voiceURI: "us" },
      { name: "French", lang: "fr-FR", default: false, localService: true, voiceURI: "fr" },
    ]);
    assert.equal(picked?.name, "Google US English");
  });
});

describe("vote cues", () => {
  it("has 45 distinct vote cues", () => {
    assert.equal(VOTE_CUES.length, 45);
    assert.equal(new Set(VOTE_CUES).size, 45);
    for (const cue of VOTE_CUES) assert.match(cue, /vot|tap|pick|choose|choice|settle|decide|judgment/i);
  });

  it("never repeats a cue until all 45 are used, and never repeats across the cycle boundary", () => {
    resetVoteCues();
    let previousLast: string | null = null;
    for (let cycle = 0; cycle < 40; cycle += 1) {
      const seen = Array.from({ length: 45 }, () => nextVoteCue());
      assert.equal(new Set(seen).size, 45, "cycle " + cycle);
      if (previousLast) assert.notEqual(seen[0], previousLast, "repeat across cycle boundary " + cycle);
      previousLast = seen[44]!;
    }
  });

  it("uses the same cue for the same matchup so speech and banner agree", () => {
    const r = room({
      phase: { name: "vote", roundIndex: 1, matchupIndex: 2, matchupTotal: 4, endsAt: 1 },
      matchup: {
        prompt: "A bad band name",
        aText: "One",
        bText: "Two",
        aName: null,
        bName: null,
        votesA: 0,
        votesB: 0,
        pointsA: null,
        pointsB: null,
        unanimous: false,
        tie: false,
        voterTotal: 2,
        votedCount: 0,
      },
    });
    const first = hostScript(r, "classic")[3];
    assert.equal(hostScript(r, "classic")[3], first);
    assert.equal(hostScript(r, "bombastic")[3], first);
    assert.ok(VOTE_CUES.includes(first ?? ""));
  });
});
