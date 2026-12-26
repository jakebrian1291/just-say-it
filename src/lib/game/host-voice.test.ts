import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hostBeatKey, hostScript, pickHostVoice, resetHostLinesForTest } from "./host-voice.ts";
import type { PublicRoom } from "./types.ts";

function room(partial: Partial<PublicRoom> & Pick<PublicRoom, "phase">): PublicRoom {
  return {
    code: "ABCD",
    accent: "yellow",
    players: [
      { id: "a", name: "Alex", score: 400, connected: true, ready: false },
      { id: "b", name: "Sam", score: 1200, connected: true, ready: false },
    ],
    round: { title: "Round 1", kicker: "Yellow", detail: "Four prompts each.", pointsPerVote: 100, accent: "yellow" },
    matchup: null,
    ...partial,
  };
}

describe("host voice", () => {
  it("reads the prompt and both answers on a vote", () => {
    resetHostLinesForTest();
    const script = hostScript(
      room({
        phase: { name: "vote", roundIndex: 2, matchupIndex: 0, matchupTotal: 4, endsAt: 1 },
        matchup: {
          prompt: "The secret clause in a contract signed with a raccoon",
          aText: "No refunds after midnight snacks",
          bText: "The raccoon keeps the deposit",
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
    );
    assert.equal(script.length, 4);
    assert.match(script[1] ?? "", /secret clause in a contract signed with a raccoon/);
    assert.match(script[2] ?? "", /Answer A: No refunds after midnight snacks/);
    assert.match(script[3] ?? "", /Answer B: The raccoon keeps the deposit/);
  });

  it("calls a unanimous reveal a Just Say It landslide", () => {
    resetHostLinesForTest();
    const script = hostScript(
      room({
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
      }),
    );
    assert.match(script[0] ?? "", /LANDSLIDE/);
    assert.match(script[0] ?? "", /Just Say It/);
  });

  it("names the podium winner", () => {
    const script = hostScript(room({ phase: { name: "final" } }));
    assert.match(script[0] ?? "", /Sam wins Just Say It/);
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
