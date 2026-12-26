// Andy Poland / Quiplash 2-inspired multi-track Web Audio looping soundtrack
// 100% original synthesized funk/synth-pop game-show loops — zero external MP3s.

import { getAudioContext, isAudioPrimed } from "./sfx";

export type MusicTrack = "none" | "lobby" | "writing" | "writing-hurry" | "vote" | "celebrate";

const MUSIC_KEY = "just-say-it:music";

let masterGain: GainNode | null = null;
let timerId: number | null = null;
let activeTrack: MusicTrack = "none";
let nextNoteTime = 0;
let stepIndex = 0;
let ducked = false;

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
  masterGain.gain.setValueAtTime(ducked ? 0.07 : 0.2, c.currentTime);
  masterGain.connect(c.destination);
  return masterGain;
}

export function setMusicDucked(isDucked: boolean) {
  ducked = isDucked;
  const c = getAudioContext();
  if (!c || !masterGain) return;
  const target = readMusicOn() ? (ducked ? 0.065 : 0.2) : 0.0001;
  masterGain.gain.cancelScheduledValues(c.currentTime);
  masterGain.gain.setTargetAtTime(target, c.currentTime, 0.08);
}

// MIDI note number to frequency
function midi(n: number): number {
  return 440 * Math.pow(2, (n - 69) / 12);
}

function playBass(c: AudioContext, dest: AudioNode, note: number, time: number, dur: number, vol = 0.24) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  const filter = c.createBiquadFilter();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(midi(note), time);
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(520, time);
  filter.frequency.exponentialRampToValueAtTime(180, time + dur);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(vol, time + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + dur + 0.02);
}

function playPluck(
  c: AudioContext,
  dest: AudioNode,
  note: number,
  time: number,
  dur: number,
  type: OscillatorType = "square",
  vol = 0.09,
  cutoff = 1800,
) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  const filter = c.createBiquadFilter();
  osc.type = type;
  osc.frequency.setValueAtTime(midi(note), time);
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(cutoff, time);
  filter.frequency.exponentialRampToValueAtTime(420, time + dur);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(vol, time + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + dur + 0.02);
}

function playKick(c: AudioContext, dest: AudioNode, time: number, vol = 0.24) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(135, time);
  osc.frequency.exponentialRampToValueAtTime(44, time + 0.09);
  gain.gain.setValueAtTime(vol, time);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.12);
}

function playHat(c: AudioContext, dest: AudioNode, time: number, vol = 0.05) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = "square";
  osc.frequency.setValueAtTime(6400 + (stepIndex % 3) * 450, time);
  gain.gain.setValueAtTime(vol, time);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.024);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.03);
}

function playRim(c: AudioContext, dest: AudioNode, time: number, vol = 0.08) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(920, time);
  osc.frequency.exponentialRampToValueAtTime(340, time + 0.03);
  gain.gain.setValueAtTime(vol, time);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.04);
}

interface TrackPattern {
  bpm: number;
  bass: (number | null)[];
  lead: (number | null)[];
  chords: (number[] | null)[];
  kick: number[];
  rim: number[];
  hat: number[];
  leadType: OscillatorType;
}

const PATTERNS: Record<Exclude<MusicTrack, "none">, TrackPattern> = {
  // Laid-back bouncy funk-marimba lobby groove (F major / D minor swing)
  lobby: {
    bpm: 112,
    bass: [41, null, 41, null, 45, null, 48, 45, 43, null, 43, null, 48, null, 46, 43],
    lead: [69, null, 72, 74, null, 72, 69, null, 67, null, 70, 72, null, 69, 65, null],
    chords: [
      [60, 65, 69], null, null, [60, 65, 69], null, null, [62, 65, 69], null,
      [58, 62, 67], null, null, [58, 62, 67], null, null, [60, 64, 67], null,
    ],
    kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0],
    rim:  [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat:  [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0],
    leadType: "triangle",
  },
  // Upbeat ticking game-show synth-funk writing groove (C mixolydian bounce)
  writing: {
    bpm: 124,
    bass: [48, null, 48, 55, 53, null, 50, null, 48, null, 55, null, 58, 55, 53, 50],
    lead: [72, 76, null, 79, null, 76, 74, null, 72, null, 74, 76, 79, null, 76, null],
    chords: [
      [60, 64, 67], null, [60, 64, 67], null, [62, 65, 69], null, null, null,
      [60, 64, 67], null, null, [62, 67, 70], null, null, [64, 67, 72], null,
    ],
    kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0],
    rim:  [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
    hat:  [1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1],
    leadType: "square",
  },
  // Hurry-up final 15 seconds! Faster, transposed up a whole step (D), urgent pulse
  "writing-hurry": {
    bpm: 148,
    bass: [50, 50, 57, 50, 55, 50, 53, 50, 50, 50, 57, 55, 60, 57, 55, 53],
    lead: [74, 78, 81, 78, 76, 74, 78, null, 74, 78, 81, 86, 81, 78, 76, 74],
    chords: [
      [62, 66, 69], null, [62, 66, 69], null, [64, 67, 71], null, [64, 67, 71], null,
      [62, 66, 69], null, [65, 69, 72], null, [67, 71, 74], null, [69, 73, 76], null,
    ],
    kick: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1],
    rim:  [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    hat:  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    leadType: "sawtooth",
  },
  // Groovy inquisitive voting groove (G funk bounce)
  vote: {
    bpm: 116,
    bass: [43, null, null, 46, 48, null, 43, null, 45, null, 48, null, 50, 48, 46, null],
    lead: [67, null, 70, 72, null, 74, 72, 70, 69, null, 72, null, 74, null, 77, null],
    chords: [
      [59, 62, 67], null, null, null, [60, 64, 67], null, null, [60, 64, 67],
      [62, 66, 69], null, null, null, [62, 65, 69], null, [62, 67, 71], null,
    ],
    kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0],
    rim:  [0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0],
    hat:  [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0],
    leadType: "triangle",
  },
  // Upbeat celebratory reveal/scoreboard/finale bumper (Bb major pop-funk)
  celebrate: {
    bpm: 126,
    bass: [46, null, 46, 53, 50, null, 53, null, 51, null, 53, null, 55, 53, 50, 48],
    lead: [70, 74, 77, null, 82, 79, 77, null, 75, 77, 79, null, 82, null, 86, null],
    chords: [
      [58, 62, 65, 69], null, null, [58, 62, 65], null, null, [60, 63, 67], null,
      [63, 67, 70], null, null, [65, 69, 72], null, null, [65, 69, 74], null,
    ],
    kick: [1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 1, 0],
    rim:  [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat:  [1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1],
    leadType: "sawtooth",
  },
};

function scheduleStep(c: AudioContext, dest: AudioNode, pattern: TrackPattern, step: number, time: number) {
  const stepDur = 60 / pattern.bpm / 4; // 16th note
  const idx = step % 16;

  const bassNote = pattern.bass[idx];
  if (bassNote != null) playBass(c, dest, bassNote, time, stepDur * 1.9, 0.25);

  const leadNote = pattern.lead[idx];
  if (leadNote != null) {
    playPluck(c, dest, leadNote, time, stepDur * 1.35, pattern.leadType, 0.085, 2200);
  }

  const chord = pattern.chords[idx];
  if (chord) {
    for (const n of chord) {
      playPluck(c, dest, n, time, stepDur * 1.6, "triangle", 0.048, 1500);
    }
  }

  if (pattern.kick[idx]) playKick(c, dest, time, 0.22);
  if (pattern.rim[idx]) playRim(c, dest, time, 0.075);
  if (pattern.hat[idx]) playHat(c, dest, time, 0.038);
}

function tick() {
  if (activeTrack === "none" || !readMusicOn() || !isAudioPrimed()) return;
  const c = getAudioContext();
  if (!c || c.state !== "running") return;
  const dest = ensureMaster(c);
  const pattern = PATTERNS[activeTrack];
  const stepDur = 60 / pattern.bpm / 4;

  // Catch up cleanly if tab was backgrounded
  if (nextNoteTime < c.currentTime - 0.2) {
    nextNoteTime = c.currentTime + 0.03;
  }

  while (nextNoteTime < c.currentTime + 0.14) {
    scheduleStep(c, dest, pattern, stepIndex, nextNoteTime);
    nextNoteTime += stepDur;
    stepIndex = (stepIndex + 1) % 16;
  }
}

export function setMusicTrack(track: MusicTrack) {
  if (track === activeTrack && timerId != null) return;
  activeTrack = track;
  if (track === "none" || !readMusicOn()) {
    stopMusic();
    return;
  }
  const c = getAudioContext();
  if (!c || !isAudioPrimed()) return;
  ensureMaster(c);
  setMusicDucked(ducked);
  if (timerId == null) {
    nextNoteTime = c.currentTime + 0.04;
    stepIndex = 0;
    timerId = window.setInterval(tick, 45);
  }
}

export function stopMusic() {
  if (timerId != null && typeof window !== "undefined") {
    window.clearInterval(timerId);
    timerId = null;
  }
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
  activeTrack = track;
  if (timerId == null) {
    nextNoteTime = c.currentTime + 0.04;
    stepIndex = 0;
    timerId = window.setInterval(tick, 45);
  }
}
