import { useEffect, useRef, useState } from "react";
import {
  cancelHostVoice,
  hostBeatKey,
  hostScript,
  persistHostVoiceOn,
  primeHostVoice,
  readHostVoiceOn,
  speakHost,
} from "@/lib/game/host-voice";
import type { PublicRoom } from "@/lib/game/types";

export function useHostVoice(room: PublicRoom | null) {
  const [voiceOn, setVoiceOn] = useState(() => readHostVoiceOn());
  const roomRef = useRef(room);
  const voiceRef = useRef(voiceOn);
  roomRef.current = room;
  voiceRef.current = voiceOn;

  useEffect(() => {
    setVoiceOn(readHostVoiceOn());
    const prime = () => {
      primeHostVoice();
      const current = roomRef.current;
      if (current && voiceRef.current) speakHost(hostScript(current), true);
    };
    window.addEventListener("pointerdown", prime, { once: true });
    window.addEventListener("keydown", prime, { once: true });
    return () => {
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
      return;
    }
    speakHost(hostScript(current), voiceRef.current);
    return () => cancelHostVoice();
  }, [beat]);

  function setMuted(muted: boolean) {
    const on = !muted;
    persistHostVoiceOn(on);
    setVoiceOn(on);
    voiceRef.current = on;
    if (!on) {
      cancelHostVoice();
      return;
    }
    primeHostVoice();
    const current = roomRef.current;
    if (current) speakHost(hostScript(current), true);
  }

  function toggleVoice() {
    setMuted(voiceRef.current);
  }

  return { voiceOn, toggleVoice };
}
