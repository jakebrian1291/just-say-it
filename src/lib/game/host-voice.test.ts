import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hostBeatKey, hostJoinLine, hostScript, pickHostVoice } from "./host-voice.ts";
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
