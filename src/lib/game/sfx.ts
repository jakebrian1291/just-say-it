// Quiplash 2-inspired Web Audio API sound effects engine (zero external MP3s)

const SFX_KEY = "just-say-it:sfx";

let ctx: AudioContext | null = null;
let primed = false;
let noiseBuffer: AudioBuffer | null = null;

export function readSfxOn(): boolean {
  if (typeof window === "undefined") return true;
  return window.localStorage.getItem(SFX_KEY) !== "0";
}

export function persistSfxOn(on: boolean) {
  if (typeof window === "undefined") return;
  if (on) window.localStorage.removeItem(SFX_KEY);
  else window.localStorage.setItem(SFX_KEY, "0");
}

export function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  ctx ??= new Ctx();
  return ctx;
}

export function isAudioPrimed(): boolean {
  return primed;
}

export function primeAudio(): AudioContext | null {
  primed = true;
  const c = getAudioContext();
  if (!c) return null;
  if (c.state === "suspended") void c.resume();
  return c;
}

function readyCtx(): AudioContext | null {
  if (!readSfxOn()) return null;
  const c = getAudioContext();
  if (!c || !primed) return null;
  if (c.state === "suspended") void c.resume();
  return c;
}

function getNoiseBuffer(c: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === c.sampleRate) return noiseBuffer;
  const length = Math.floor(c.sampleRate * 1.5);
  const buffer = c.createBuffer(1, length, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function tone(
  c: AudioContext,
  opts: {
    type?: OscillatorType;
    freq: number;
    endFreq?: number;
    start: number;
    dur: number;
    vol?: number;
    attack?: number;
    filterFreq?: number;
  },
) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = opts.type ?? "triangle";
  osc.frequency.setValueAtTime(opts.freq, opts.start);
  if (opts.endFreq != null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), opts.start + opts.dur);
  }
  const vol = opts.vol ?? 0.14;
  const atk = opts.attack ?? 0.008;
  gain.gain.setValueAtTime(0.0001, opts.start);
  gain.gain.linearRampToValueAtTime(vol, opts.start + atk);
  gain.gain.exponentialRampToValueAtTime(0.0001, opts.start + opts.dur);

  if (opts.filterFreq) {
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(opts.filterFreq, opts.start);
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }
  gain.connect(c.destination);
  osc.start(opts.start);
  osc.stop(opts.start + opts.dur + 0.02);
}

function noiseBurst(
  c: AudioContext,
  opts: {
    start: number;
    dur: number;
    vol?: number;
    filterType?: BiquadFilterType;
    freqStart?: number;
    freqEnd?: number;
    q?: number;
  },
) {
  const src = c.createBufferSource();
  src.buffer = getNoiseBuffer(c);
  const filter = c.createBiquadFilter();
  filter.type = opts.filterType ?? "bandpass";
  filter.Q.value = opts.q ?? 1.4;
  filter.frequency.setValueAtTime(opts.freqStart ?? 1200, opts.start);
  if (opts.freqEnd != null) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, opts.freqEnd), opts.start + opts.dur);
  }
  const gain = c.createGain();
  const vol = opts.vol ?? 0.12;
  gain.gain.setValueAtTime(0.0001, opts.start);
  gain.gain.linearRampToValueAtTime(vol, opts.start + Math.min(0.03, opts.dur * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, opts.start + opts.dur);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(c.destination);
  src.start(opts.start);
  src.stop(opts.start + opts.dur + 0.02);
}

// 1. Subtle tactile UI button click
export function playUiClick() {
  const c = readyCtx();
  if (!c) return;
  const now = c.currentTime;
  tone(c, { type: "triangle", freq: 520, endFreq: 860, start: now, dur: 0.045, vol: 0.09, attack: 0.003 });
}

// 2. Lobby player join bouncy pop + ascending chime
export function playJoinPop(playerIndex = 0) {
  const c = readyCtx();
  if (!c) return;
  const now = c.currentTime;
  const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
  const base = scale[playerIndex % scale.length] ?? 523.25;
  // Cartoon bubble pop
  tone(c, { type: "sine", freq: base * 0.45, endFreq: base * 1.15, start: now, dur: 0.075, vol: 0.16, attack: 0.004 });
  // Cheerful marimba double-chime
  tone(c, { type: "triangle", freq: base, start: now + 0.06, dur: 0.18, vol: 0.14 });
  tone(c, { type: "triangle", freq: base * 1.25, start: now + 0.14, dur: 0.24, vol: 0.15 });
}

// 3. Game start & round banner transition whoosh + funky brass sting
export function playRoundFanfare(roundIndex = 0) {
  const c = readyCtx();
  if (!c) return;
  const now = c.currentTime;
  // Transition whoosh
  noiseBurst(c, { start: now, dur: 0.22, vol: 0.12, filterType: "bandpass", freqStart: 350, freqEnd: 2600, q: 1.8 });
  // Punchy brass stab progression (transposes slightly higher each round!)
  const mult = roundIndex === 0 ? 1 : roundIndex === 1 ? 1.122 : 1.26;
  const lead = [392, 493.88, 587.33, 783.99].map((f) => f * mult);
  lead.forEach((f, i) => {
    const t = now + 0.09 + i * 0.075;
    const isLast = i === lead.length - 1;
    tone(c, {
      type: "sawtooth",
      freq: f,
      start: t,
      dur: isLast ? 0.42 : 0.13,
      vol: isLast ? 0.11 : 0.08,
      filterFreq: 2200,
    });
    tone(c, {
      type: "triangle",
      freq: f * 0.5,
      start: t,
      dur: isLast ? 0.42 : 0.13,
      vol: isLast ? 0.13 : 0.09,
    });
  });
}

// 4. Writing/Voting hurry-up warning ticks (last 10-15 seconds)
export function playHurryTick(secondsLeft: number) {
  const c = readyCtx();
  if (!c) return;
  const now = c.currentTime;
  const urgent = secondsLeft <= 5;
  const pitch = urgent ? 1180 + (5 - secondsLeft) * 75 : 880;
  // Crisp woodblock tick
  tone(c, { type: "sine", freq: pitch, endFreq: pitch * 0.85, start: now, dur: 0.045, vol: urgent ? 0.14 : 0.09, attack: 0.002 });
  if (urgent) {
    tone(c, { type: "triangle", freq: pitch * 1.25, start: now + 0.06, dur: 0.04, vol: 0.08, attack: 0.002 });
  }
}

// 5. Time's-up game-show buzzer + gong
export function playTimesUp() {
  const c = readyCtx();
  if (!c) return;
  const now = c.currentTime;
  // Warm low-mid game-show horn
  [185, 233.08, 277.18].forEach((freq) => {
    tone(c, { type: "sawtooth", freq, endFreq: freq * 0.96, start: now, dur: 0.52, vol: 0.085, filterFreq: 1100 });
  });
  // Metallic gong shimmer
  noiseBurst(c, { start: now, dur: 0.45, vol: 0.09, filterType: "highpass", freqStart: 1800, freqEnd: 900, q: 0.8 });
}

// 6. Matchup prompt slam & Answer A / B left/right reveal swooshes + pops
export function playCardSlam(kind: "prompt" | "a" | "b" = "prompt") {
  const c = readyCtx();
  if (!c) return;
  const now = c.currentTime;
  if (kind === "prompt") {
    noiseBurst(c, { start: now, dur: 0.14, vol: 0.1, filterType: "bandpass", freqStart: 420, freqEnd: 1800 });
    tone(c, { type: "sine", freq: 150, endFreq: 52, start: now + 0.04, dur: 0.16, vol: 0.22, attack: 0.003 });
    tone(c, { type: "triangle", freq: 440, start: now + 0.05, dur: 0.14, vol: 0.11 });
    return;
  }
  const pitch = kind === "a" ? 523.25 : 659.25;
  noiseBurst(c, {
    start: now,
    dur: 0.11,
    vol: 0.08,
    filterType: "bandpass",
    freqStart: kind === "a" ? 600 : 800,
    freqEnd: kind === "a" ? 2100 : 2500,
  });
  tone(c, { type: "sine", freq: pitch * 0.55, endFreq: pitch, start: now + 0.03, dur: 0.085, vol: 0.15, attack: 0.003 });
  tone(c, { type: "triangle", freq: pitch, start: now + 0.05, dur: 0.16, vol: 0.12 });
}

// 7. Voting start upbeat chime
export function playVoteStart() {
  const c = readyCtx();
  if (!c) return;
  const now = c.currentTime;
  [523.25, 659.25, 783.99].forEach((freq, i) => {
    tone(c, { type: "triangle", freq, start: now + i * 0.065, dur: 0.18, vol: 0.12 });
  });
}

// 8. Individual vote tally pop — ascending comic pitch per vote (classic Quiplash 2!)
export function playVotePop(index: number) {
  const c = readyCtx();
  if (!c) return;
  const now = c.currentTime;
  // Major pentatonic ladder climbing with each vote
  const ladder = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
  const freq = ladder[Math.min(index, ladder.length - 1)] ?? 1318.51;
  tone(c, { type: "sine", freq: freq * 0.6, endFreq: freq * 1.06, start: now, dur: 0.065, vol: 0.18, attack: 0.003 });
  tone(c, { type: "triangle", freq, start: now + 0.02, dur: 0.17, vol: 0.15, attack: 0.004 });
}

// 9. Unanimous JUST SAY IT massive comic slam + brass fanfare + cymbal/crowd cheer burst!
export function playJustSayIt() {
  const c = readyCtx();
  if (!c) return;
  const now = c.currentTime;
  // Huge comic stamp slam (sub thud + percussive slap)
  tone(c, { type: "sine", freq: 165, endFreq: 38, start: now, dur: 0.28, vol: 0.3, attack: 0.003 });
  noiseBurst(c, { start: now, dur: 0.11, vol: 0.18, filterType: "lowpass", freqStart: 1800, freqEnd: 300 });
  // Triumphant brass fanfare chord (C major 9 punch!)
  const chord = [523.25, 659.25, 783.99, 1046.5, 1174.66];
  chord.forEach((freq, i) => {
    tone(c, {
      type: "sawtooth",
      freq,
      start: now + 0.06 + i * 0.022,
      dur: 0.72,
      vol: 0.085,
      filterFreq: 2800,
    });
    tone(c, {
      type: "triangle",
      freq: freq * 0.5,
      start: now + 0.06 + i * 0.022,
      dur: 0.72,
      vol: 0.09,
    });
  });
  // Cymbal sizzle + crowd cheer filtered noise swell
  noiseBurst(c, { start: now + 0.04, dur: 0.95, vol: 0.13, filterType: "bandpass", freqStart: 1400, freqEnd: 2400, q: 0.6 });
  noiseBurst(c, { start: now + 0.08, dur: 0.85, vol: 0.09, filterType: "highpass", freqStart: 3800, freqEnd: 2200, q: 0.7 });
}

// 10. Quirky comic tie sting
export function playTie() {
  const c = readyCtx();
  if (!c) return;
  const now = c.currentTime;
  tone(c, { type: "sawtooth", freq: 392, endFreq: 369.99, start: now, dur: 0.18, vol: 0.09, filterFreq: 1400 });
  tone(c, { type: "sawtooth", freq: 349.23, endFreq: 311.13, start: now + 0.2, dur: 0.3, vol: 0.09, filterFreq: 1200 });
}

// 11. Scoreboard bar tick-up click & leader sting
export function playScoreTick(step = 0) {
  const c = readyCtx();
  if (!c) return;
  const now = c.currentTime;
  const freq = 620 + Math.min(step, 12) * 35;
  tone(c, { type: "triangle", freq, endFreq: freq * 1.15, start: now, dur: 0.035, vol: 0.075, attack: 0.002 });
}

export function playLeaderSting() {
  const c = readyCtx();
  if (!c) return;
  const now = c.currentTime;
  [587.33, 739.99, 880, 1174.66].forEach((freq, i) => {
    tone(c, { type: "triangle", freq, start: now + i * 0.05, dur: 0.32, vol: 0.11 });
    tone(c, { type: "sawtooth", freq, start: now + i * 0.05, dur: 0.28, vol: 0.05, filterFreq: 2400 });
  });
}

// 12. Finale snare drumroll + victory brass fanfare + sparkle arpeggio
export function playFinaleFanfare() {
  const c = readyCtx();
  if (!c) return;
  const now = c.currentTime;
  // Quick crisp snare drumroll (0.0s -> 0.55s)
  for (let i = 0; i < 11; i += 1) {
    const t = now + i * 0.048;
    const swell = 0.04 + (i / 11) * 0.1;
    noiseBurst(c, { start: t, dur: 0.042, vol: swell, filterType: "bandpass", freqStart: 1900, freqEnd: 1200, q: 1.2 });
  }
  // Big victory brass hit at 0.58s
  const hit = now + 0.58;
  const fanfare = [
    { f: 523.25, t: 0, d: 0.16 },
    { f: 659.25, t: 0.14, d: 0.16 },
    { f: 783.99, t: 0.28, d: 0.16 },
    { f: 1046.5, t: 0.44, d: 0.85 },
  ];
  fanfare.forEach((n) => {
    tone(c, { type: "sawtooth", freq: n.f, start: hit + n.t, dur: n.d, vol: 0.1, filterFreq: 2600 });
    tone(c, { type: "triangle", freq: n.f * 0.5, start: hit + n.t, dur: n.d, vol: 0.13 });
  });
  // Harmony chord on final note + crowd cheer
  [659.25, 783.99, 1318.51].forEach((f) => {
    tone(c, { type: "sawtooth", freq: f, start: hit + 0.44, dur: 0.85, vol: 0.075, filterFreq: 2800 });
  });
  noiseBurst(c, { start: hit + 0.42, dur: 1.1, vol: 0.12, filterType: "bandpass", freqStart: 1500, freqEnd: 2600, q: 0.6 });
}

// Backward-compatible chime helper (used on phone controller)
export function chime(kind: "go" | "win") {
  if (kind === "win") playVoteStart();
  else playUiClick();
}

// Bite/chomp as a character gobbles up points on the reveal
export function playChomp() {
  const c = readyCtx();
  if (!c) return;
  const now = c.currentTime;
  tone(c, { type: "square", freq: 220, endFreq: 90, start: now, dur: 0.09, vol: 0.08, filterFreq: 900 });
  tone(c, { type: "triangle", freq: 140, endFreq: 60, start: now + 0.05, dur: 0.08, vol: 0.07 });
}
