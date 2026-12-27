import { useEffect, useRef, useState } from "react";
import {
  chime,
  persistSfxOn,
  playCardSlam,
  playFinaleFanfare,
  playHurryTick,
  playJoinPop,
  playJustSayIt,
  playLeaderSting,
  playRoundFanfare,
  playScoreTick,
  playTie,
  playTimesUp,
  playVotePop,
  playVoteStart,
  primeAudio,
  readSfxOn,
} from "@/lib/game/sfx";
import {
  persistMusicOn,
  preloadMusic,
  readMusicOn,
  refreshMusicPlayback,
  setMusicDucked,
  stopMusic,
  type MusicTrack,
} from "@/lib/game/soundtrack";
import type { PublicRoom } from "@/lib/game/types";

export function usePhaseChime(name: string | null) {
  const prev = useRef<string | null>(null);
  useEffect(() => {
    if (!name) return;
    if (prev.current && prev.current !== name) chime(name === "reveal" ? "win" : "go");
    prev.current = name;
  }, [name]);
}

function trackForRoom(room: PublicRoom | null, clockMs: number | null): MusicTrack {
  if (!room) return "none";
  switch (room.phase.name) {
    case "lobby":
      return "lobby";
    case "intro":
      return "celebrate";
    case "writing":
      return clockMs != null && clockMs <= 15_000 ? "writing-hurry" : "writing";
    case "vote":
      return "vote";
    case "reveal":
    case "score":
      return "celebrate";
    case "round3":
    case "final":
      return "final";
  }
}

export function useGameAudio(room: PublicRoom | null, clockMs: number | null, hostSpeaking: boolean) {
  const [musicOn, setMusicOn] = useState(() => readMusicOn());
  const [sfxOn, setSfxOn] = useState(() => readSfxOn());

  const prevPhaseKey = useRef<string>("");
  const prevPlayerIds = useRef<Set<string>>(new Set());
  const lastTickSec = useRef<number>(-1);
  const track = trackForRoom(room, clockMs);
  const trackRef = useRef<MusicTrack>(track);
  trackRef.current = track;

  // Prime audio and start soundtrack on first user gesture
  useEffect(() => {
    const unlock = () => {
      primeAudio();
      preloadMusic();
      refreshMusicPlayback(trackRef.current);
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      stopMusic();
    };
  }, []);

  // Keep soundtrack track in sync with room phase & hurry-up timer
  useEffect(() => {
    if (!musicOn) {
      stopMusic();
      return;
    }
    refreshMusicPlayback(track);
  }, [track, musicOn]);

  // Duck music slightly while host voice is talking
  useEffect(() => {
    setMusicDucked(hostSpeaking);
  }, [hostSpeaking]);

  // Player join bouncy pop in lobby
  useEffect(() => {
    if (!room) return;
    const currentIds = new Set(room.players.map((p) => p.id));
    if (prevPlayerIds.current.size > 0 && room.phase.name === "lobby") {
      let joined = 0;
      for (const id of currentIds) {
        if (!prevPlayerIds.current.has(id)) joined += 1;
      }
      if (joined > 0) playJoinPop(room.players.length - 1);
    }
    prevPlayerIds.current = currentIds;
  }, [room?.players.map((p) => p.id).join(","), room?.phase.name]);

  // Phase & matchup transition SFX
  const phaseKey = room
    ? room.phase.name === "vote" || room.phase.name === "reveal"
      ? `${room.phase.name}:${room.phase.roundIndex}:${room.phase.matchupIndex}`
      : "roundIndex" in room.phase
        ? `${room.phase.name}:${room.phase.roundIndex}`
        : room.phase.name
    : "";

  useEffect(() => {
    if (!room || !phaseKey) return;
    const prev = prevPhaseKey.current;
    prevPhaseKey.current = phaseKey;
    if (!prev || prev === phaseKey) return;

    const timers: number[] = [];

    if (room.phase.name === "intro") {
      playRoundFanfare(room.phase.roundIndex);
    } else if (room.phase.name === "writing") {
      playVoteStart();
    } else if (room.phase.name === "vote") {
      if (prev.startsWith("writing:")) playTimesUp();
      playCardSlam("prompt");
      timers.push(window.setTimeout(() => playCardSlam("a"), 220));
      timers.push(window.setTimeout(() => playCardSlam("b"), 460));
      timers.push(window.setTimeout(() => playVoteStart(), 700));
    } else if (room.phase.name === "reveal" && room.matchup) {
      const totalVotes = room.matchup.votesA + room.matchup.votesB;
      // Ascending Quiplash 2 vote pops!
      for (let i = 0; i < totalVotes; i += 1) {
        timers.push(window.setTimeout(() => playVotePop(i), 180 + i * 165));
      }
      const afterVotes = 240 + totalVotes * 165;
      if (room.matchup.unanimous) {
        timers.push(window.setTimeout(() => playJustSayIt(), afterVotes));
      } else if (room.matchup.tie) {
        timers.push(window.setTimeout(() => playTie(), afterVotes));
      } else {
        timers.push(window.setTimeout(() => playLeaderSting(), afterVotes));
      }
    } else if (room.phase.name === "score") {
      for (let i = 0; i < 6; i += 1) {
        timers.push(window.setTimeout(() => playScoreTick(i), 120 + i * 90));
      }
      timers.push(window.setTimeout(() => playLeaderSting(), 720));
    } else if (room.phase.name === "round3") {
      playRoundFanfare(2);
    } else if (room.phase.name === "final") {
      playFinaleFanfare();
    }

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [phaseKey]);

  // Hurry-up countdown ticks in the final 10 seconds of Writing / Voting
  useEffect(() => {
    if (!room || clockMs == null) {
      lastTickSec.current = -1;
      return;
    }
    if (room.phase.name !== "writing" && room.phase.name !== "vote") {
      lastTickSec.current = -1;
      return;
    }
    const sec = Math.ceil(clockMs / 1000);
    if (sec <= 10 && sec > 0 && sec !== lastTickSec.current) {
      lastTickSec.current = sec;
      playHurryTick(sec);
    } else if (sec > 10) {
      lastTickSec.current = -1;
    }
  }, [room?.phase.name, clockMs != null ? Math.ceil(clockMs / 1000) : -1]);

  function toggleMusic() {
    const next = !musicOn;
    persistMusicOn(next);
    setMusicOn(next);
    primeAudio();
    if (next) refreshMusicPlayback(trackRef.current);
    else stopMusic();
  }

  function toggleSfx() {
    const next = !sfxOn;
    persistSfxOn(next);
    setSfxOn(next);
    primeAudio();
  }

  return { musicOn, toggleMusic, sfxOn, toggleSfx };
}
