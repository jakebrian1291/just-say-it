import { useCallback, useEffect, useRef, useState } from "react";
import {
  cancelHostVoice,
  hostBeatKey,
  hostHurryLine,
  hostJoinLine,
  hostScript,
  isHostAudioUnlocked,
  persistHostPersona,
  persistHostVoiceOn,
  primeHostVoice,
  readHostPersona,
  readHostVoiceOn,
  setHostAutoplayListener,
  speakHost,
  type HostPersona,
} from "@/lib/game/host-voice";
import { primeAudio } from "@/lib/game/sfx";
import type { PublicRoom } from "@/lib/game/types";

export function useHostVoice(room: PublicRoom | null, clockMs: number | null = null) {
  const [voiceOn, setVoiceOn] = useState(() => readHostVoiceOn());
  const [persona, setPersona] = useState<HostPersona>(() => readHostPersona());
  const [currentLine, setCurrentLine] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(() => !isHostAudioUnlocked());

  const roomRef = useRef(room);
  const voiceRef = useRef(voiceOn);
  const personaRef = useRef(persona);
  const seenPlayerIds = useRef<Set<string>>(new Set());
  const lobbySeen = useRef(false);
  const hurrySpokenForRound = useRef<number>(-1);

  roomRef.current = room;
  voiceRef.current = voiceOn;
  personaRef.current = persona;

  const onLineUpdate = useCallback((line: string | null) => {
    setSpeaking(line != null && voiceRef.current);
    if (line != null) setCurrentLine(line);
  }, []);

  const unlockAudio = useCallback(() => {
    primeAudio();
    primeHostVoice();
    setNeedsAudioUnlock(false);
  }, []);

  useEffect(() => {
    setVoiceOn(readHostVoiceOn());
    setPersona(readHostPersona());
    setHostAutoplayListener((blocked) => {
      setNeedsAudioUnlock(blocked);
    });

    const prime = () => {
      primeAudio();
      primeHostVoice();
      setNeedsAudioUnlock(false);
    };
    window.addEventListener("pointerdown", prime, { once: true });
    window.addEventListener("keydown", prime, { once: true });
    return () => {
      setHostAutoplayListener(null);
      window.removeEventListener("pointerdown", prime);
      window.removeEventListener("keydown", prime);
      cancelHostVoice();
    };
  }, []);

  const beat = room ? hostBeatKey(room) : "";

  useEffect(() => {
    const current = roomRef.current;
    if (!current || !beat) {
      cancelHostVoice();
      setCurrentLine(null);
      setSpeaking(false);
      return;
    }
    const script = hostScript(current, personaRef.current);
    speakHost(script, voiceRef.current, onLineUpdate, personaRef.current);
    return () => cancelHostVoice();
  }, [beat, persona, onLineUpdate]);

  // Welcome new players by name in the lobby!
  useEffect(() => {
    if (!room) return;
    if (room.phase.name !== "lobby") {
      lobbySeen.current = false;
      seenPlayerIds.current = new Set(room.players.map((p) => p.id));
      return;
    }
    if (!lobbySeen.current) {
      lobbySeen.current = true;
      seenPlayerIds.current = new Set(room.players.map((p) => p.id));
      return;
    }
    const newcomers = room.players.filter((p) => !seenPlayerIds.current.has(p.id));
    seenPlayerIds.current = new Set(room.players.map((p) => p.id));
    if (newcomers.length > 0) {
      const latest = newcomers[newcomers.length - 1]!;
      const line = hostJoinLine(latest.name, personaRef.current);
      speakHost([line], voiceRef.current, onLineUpdate, personaRef.current);
    }
  }, [room?.players.map((p) => p.id).join(","), room?.phase.name, onLineUpdate]);

  // 15-second hurry-up nudge during Writing phase!
  useEffect(() => {
    if (!room || room.phase.name !== "writing" || clockMs == null) return;
    const roundIdx = room.phase.roundIndex;
    if (clockMs <= 15_000 && clockMs > 4_000 && hurrySpokenForRound.current !== roundIdx) {
      hurrySpokenForRound.current = roundIdx;
      const line = hostHurryLine(personaRef.current);
      speakHost([line], voiceRef.current, onLineUpdate, personaRef.current);
    }
  }, [
    room?.phase.name,
    room?.phase.name === "writing" ? room.phase.roundIndex : -1,
    clockMs != null ? Math.floor(clockMs / 1000) : -1,
    onLineUpdate,
  ]);

  function setMuted(muted: boolean) {
    const on = !muted;
    persistHostVoiceOn(on);
    setVoiceOn(on);
    voiceRef.current = on;
    if (!on) {
      cancelHostVoice();
      setSpeaking(false);
      return;
    }
    unlockAudio();
    const current = roomRef.current;
    if (current) {
      speakHost(hostScript(current, personaRef.current), true, onLineUpdate, personaRef.current);
    }
  }

  function toggleVoice() {
    setMuted(voiceRef.current);
  }

  function togglePersona() {
    const next: HostPersona = personaRef.current === "classic" ? "bombastic" : "classic";
    persistHostPersona(next);
    setPersona(next);
    personaRef.current = next;
    unlockAudio();
    const current = roomRef.current;
    if (current) {
      speakHost(hostScript(current, next), voiceRef.current, onLineUpdate, next);
    }
  }

  return {
    voiceOn,
    toggleVoice,
    persona,
    togglePersona,
    currentLine,
    speaking,
    needsAudioUnlock,
    unlockAudio,
  };
}
