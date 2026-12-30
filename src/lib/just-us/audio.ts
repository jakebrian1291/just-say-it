import { getAudioContext, primeAudio, readSfxOn } from "@/lib/game/sfx";

/** Original Just Us audio: synthesized lounge chords + soft SFX. Nothing sampled. */

const MUSIC_KEY = "just-us:music";
const VOICE_KEY = "just-us:voice";

export function readJuMusicOn() {
  if (typeof window === "undefined") return true;
  return window.localStorage.getItem(MUSIC_KEY) !== "0";
}
export function persistJuMusicOn(on: boolean) {
  window.localStorage.setItem(MUSIC_KEY, on ? "1" : "0");
}
export function readJuVoiceOn() {
  if (typeof window === "undefined") return true;
  return window.localStorage.getItem(VOICE_KEY) !== "0";
}
export function persistJuVoiceOn(on: boolean) {
  window.localStorage.setItem(VOICE_KEY, on ? "1" : "0");
}

export function juPrime() {
  primeAudio();
}

// Fmaj7, Dm7, Gm7, C7 — a slow, warm loop.
const CHORDS = [
  [174.61, 220.0, 261.63, 329.63],
  [146.83, 174.61, 220.0, 261.63],
  [196.0, 233.08, 293.66, 349.23],
  [130.81, 164.81, 233.08, 293.66],
];
const BASS = [87.31, 73.42, 98.0, 65.41];
const BEAT = 0.5; // seconds per eighth note
const BAR = BEAT * 8;

let musicGain: GainNode | null = null;
let musicTimer = 0;
let nextBarTime = 0;
let barIndex = 0;
let musicOn = false;
let ducked = false;

function level() {
  if (!readJuMusicOn()) return 0.0001;
  return ducked ? 0.05 : 0.16;
}

function tone(c: AudioContext, freq: number, at: number, dur: number, type: OscillatorType, peak: number, dest: AudioNode) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.04);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g);
  g.connect(dest);
  o.start(at);
  o.stop(at + dur + 0.05);
}

function scheduleBar(c: AudioContext, at: number, idx: number, dest: AudioNode) {
  const chord = CHORDS[idx % CHORDS.length]!;
  // soft pad
  for (const f of chord) tone(c, f, at, BAR * 0.95, "triangle", 0.05, dest);
  // walking bass
  tone(c, BASS[idx % BASS.length]!, at, BEAT * 3.5, "sine", 0.35, dest);
  tone(c, BASS[idx % BASS.length]! * 1.5, at + BEAT * 4, BEAT * 3.5, "sine", 0.28, dest);
  // gentle plucked arpeggio
  const arp = [0, 2, 1, 3, 2, 0, 3, 1];
  arp.forEach((n, i) => tone(c, chord[n]! * 2, at + i * BEAT, BEAT * 1.4, "sine", 0.07, dest));
}

function tick() {
  const c = getAudioContext();
  if (!c || !musicOn || !musicGain) return;
  while (nextBarTime < c.currentTime + 1.2) {
    scheduleBar(c, Math.max(nextBarTime, c.currentTime + 0.02), barIndex, musicGain);
    nextBarTime += BAR;
    barIndex += 1;
  }
}

export function juStartMusic() {
  const c = getAudioContext();
  if (!c) return;
  if (c.state === "suspended") void c.resume();
  if (!musicGain) {
    musicGain = c.createGain();
    musicGain.connect(c.destination);
  }
  musicGain.gain.setTargetAtTime(level(), c.currentTime, 0.2);
  if (musicOn) return;
  musicOn = true;
  nextBarTime = c.currentTime + 0.05;
  tick();
  musicTimer = window.setInterval(tick, 400);
}

export function juStopMusic() {
  musicOn = false;
  window.clearInterval(musicTimer);
  const c = getAudioContext();
  if (c && musicGain) musicGain.gain.setTargetAtTime(0.0001, c.currentTime, 0.1);
}

export function juRefreshMusic() {
  const c = getAudioContext();
  if (c && musicGain) musicGain.gain.setTargetAtTime(level(), c.currentTime, 0.1);
}

export function juDuckMusic(d: boolean) {
  ducked = d;
  juRefreshMusic();
}

function sfxCtx(): AudioContext | null {
  if (!readSfxOn()) return null;
  const c = getAudioContext();
  if (!c) return null;
  if (c.state === "suspended") void c.resume();
  return c;
}

export function juSfx(kind: "click" | "join" | "lock" | "sync" | "miss" | "finale" | "reveal") {
  const c = sfxCtx();
  if (!c) return;
  const t = c.currentTime;
  const out = c.createGain();
  out.gain.value = 0.5;
  out.connect(c.destination);
  if (kind === "click") tone(c, 880, t, 0.08, "sine", 0.25, out);
  if (kind === "join") {
    tone(c, 523.25, t, 0.18, "triangle", 0.3, out);
    tone(c, 783.99, t + 0.1, 0.25, "triangle", 0.3, out);
  }
  if (kind === "lock") tone(c, 659.25, t, 0.15, "sine", 0.3, out);
  if (kind === "reveal") {
    [392, 493.88, 587.33].forEach((f, i) => tone(c, f, t + i * 0.09, 0.3, "triangle", 0.25, out));
  }
  if (kind === "sync") {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(c, f, t + i * 0.08, 0.45, "sine", 0.3, out));
  }
  if (kind === "miss") {
    tone(c, 311.13, t, 0.25, "triangle", 0.28, out);
    tone(c, 233.08, t + 0.18, 0.4, "triangle", 0.28, out);
  }
  if (kind === "finale") {
    [349.23, 440, 523.25, 659.25, 698.46, 880].forEach((f, i) => tone(c, f, t + i * 0.12, 0.6, "triangle", 0.28, out));
  }
}

// ---- Host voice via the existing free /api/tts endpoint ----
let voiceAudio: HTMLAudioElement | null = null;
let voiceToken = 0;

export function juCancelVoice() {
  voiceToken += 1;
  if (voiceAudio) {
    voiceAudio.pause();
    voiceAudio = null;
  }
  juDuckMusic(false);
}

export async function juSpeak(text: string): Promise<void> {
  if (!readJuVoiceOn() || typeof window === "undefined") return;
  const my = ++voiceToken;
  if (voiceAudio) voiceAudio.pause();
  try {
    const res = await fetch("/api/tts?" + new URLSearchParams({ text, persona: "classic" }).toString());
    if (!res.ok || my !== voiceToken) return;
    const blob = await res.blob();
    if (my !== voiceToken) return;
    const audio = new Audio(URL.createObjectURL(blob));
    voiceAudio = audio;
    juDuckMusic(true);
    await new Promise<void>((resolve) => {
      audio.onended = () => resolve();
      audio.onerror = () => resolve();
      audio.play().catch(() => resolve());
    });
    if (my === voiceToken) juDuckMusic(false);
  } catch {
    juDuckMusic(false);
  }
}
