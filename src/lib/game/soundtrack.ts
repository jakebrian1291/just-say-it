// Just Say It - audio-file soundtrack (drop-in replacement for soundtrack.ts).
// Plays the original rendered loops in /music/*.mp3 through Web Audio so loops are
// sample-accurate and gapless. Keeps the exact public API of the old synthesized
// soundtrack, so use-chime.ts and the Music / SFX / Host toggles need no changes.

import { getAudioContext, isAudioPrimed } from "./sfx";

export type MusicTrack = "none" | "lobby" | "writing" | "writing-hurry" | "vote" | "celebrate" | "final";

const MUSIC_KEY = "just-say-it:music";

// Same levels as the synthesized soundtrack: 0.2 normally, 0.065 while the host talks.
const LEVEL = 0.2;
const DUCKED_LEVEL = 0.065;
const CROSSFADE_S = 0.45;

// Optional: set true to use the bonus "final" loop on the round-3 interstitial and winner screen.
export const USE_FINAL_TRACK = true;

const FILES: Record<Exclude<MusicTrack, "none">, string> = {
  lobby: "/music/lobby.mp3",
  writing: "/music/writing.mp3",
  "writing-hurry": "/music/writing-hurry.mp3",
  vote: "/music/vote.mp3",
  celebrate: "/music/celebrate.mp3",
  final: "/music/final.mp3",
};

type Playing = { src: AudioBufferSourceNode; gain: GainNode };

let masterGain: GainNode | null = null;
let activeTrack: MusicTrack = "none";
let current: Playing | null = null;
let ducked = false;
let startToken = 0;
const buffers = new Map<string, Promise<AudioBuffer>>();

export function readMusicOn(): boolean {
  if (typeof window === "undefined") return true;
  return window.localStorage.getItem(MUSIC_KEY) !== "0";
}

export function persistMusicOn(on: boolean) {
  if (typeof window === "undefined") return;
  if (on) window.localStorage.removeItem(MUSIC_KEY);
  else window.localStorage.setItem(MUSIC_KEY, "0");
}

function ensureMaster(c: AudioContext): GainNode {
  if (masterGain && masterGain.context === c) return masterGain;
  masterGain = c.createGain();
  masterGain.gain.setValueAtTime(ducked ? DUCKED_LEVEL : LEVEL, c.currentTime);
  masterGain.connect(c.destination);
  return masterGain;
}

function loadBuffer(c: AudioContext, track: Exclude<MusicTrack, "none">): Promise<AudioBuffer> {
  let p = buffers.get(track);
  if (!p) {
    p = fetch(FILES[track])
      .then((r) => {
        if (!r.ok) throw new Error("music fetch failed: " + FILES[track]);
        return r.arrayBuffer();
      })
      .then((ab) => c.decodeAudioData(ab));
    p.catch(() => buffers.delete(track));
    buffers.set(track, p);
  }
  return p;
}

/** Warm the cache so the first phase change doesn't wait on the network. */
export function preloadMusic() {
  const c = getAudioContext();
  if (!c) return;
  (Object.keys(FILES) as Array<Exclude<MusicTrack, "none">>).forEach((t) => {
    if (t === "final" && !USE_FINAL_TRACK) return;
    void loadBuffer(c, t).catch(() => undefined);
  });
}

export function setMusicDucked(isDucked: boolean) {
  ducked = isDucked;
  const c = getAudioContext();
  if (!c || !masterGain) return;
  const target = readMusicOn() ? (ducked ? DUCKED_LEVEL : LEVEL) : 0.0001;
  masterGain.gain.cancelScheduledValues(c.currentTime);
  masterGain.gain.setTargetAtTime(target, c.currentTime, 0.08);
}

function fadeOutAndStop(c: AudioContext, p: Playing, seconds: number) {
  const now = c.currentTime;
  p.gain.gain.cancelScheduledValues(now);
  p.gain.gain.setValueAtTime(p.gain.gain.value, now);
  p.gain.gain.linearRampToValueAtTime(0.0001, now + seconds);
  try {
    p.src.stop(now + seconds + 0.05);
  } catch {
    /* already stopped */
  }
}

function stopCurrent(fade = 0.12) {
  const c = getAudioContext();
  if (current && c) fadeOutAndStop(c, current, fade);
  current = null;
}

async function startTrack(track: Exclude<MusicTrack, "none">) {
  const c = getAudioContext();
  if (!c || !isAudioPrimed()) return;
  const token = ++startToken;
  let buffer: AudioBuffer;
  try {
    buffer = await loadBuffer(c, track);
  } catch {
    return;
  }
  // A newer request (or a stop) happened while loading.
  if (token !== startToken || activeTrack !== track || !readMusicOn()) return;
  const master = ensureMaster(c);
  setMusicDucked(ducked);
  const gain = c.createGain();
  const now = c.currentTime;
  gain.gain.setValueAtTime(current ? 0.0001 : 1, now);
  if (current) gain.gain.linearRampToValueAtTime(1, now + CROSSFADE_S);
  gain.connect(master);
  const src = c.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.loopStart = 0;
  src.loopEnd = buffer.duration;
  src.connect(gain);
  src.start(now);
  if (current) fadeOutAndStop(c, current, CROSSFADE_S);
  current = { src, gain };
}

export function setMusicTrack(track: MusicTrack) {
  if (track === activeTrack && (track === "none" || current)) return;
  activeTrack = track;
  if (track === "none" || !readMusicOn()) {
    startToken++;
    stopCurrent();
    stopMusic();
    return;
  }
  void startTrack(track);
}

export function stopMusic() {
  startToken++;
  stopCurrent(0.12);
  const c = getAudioContext();
  if (c && masterGain) {
    masterGain.gain.cancelScheduledValues(c.currentTime);
    masterGain.gain.setTargetAtTime(0.0001, c.currentTime, 0.05);
  }
}

export function refreshMusicPlayback(track: MusicTrack) {
  if (!readMusicOn() || track === "none") {
    activeTrack = track;
    stopMusic();
    return;
  }
  const c = getAudioContext();
  if (!c || !isAudioPrimed()) {
    activeTrack = track;
    return;
  }
  if (c.state === "suspended") void c.resume();
  ensureMaster(c);
  setMusicDucked(ducked);
  if (track === activeTrack && current) return;
  activeTrack = track;
  void startTrack(track);
}
