import type { PublicPlayer, PublicRoom } from "./types.ts";

export type HostPersona = "classic" | "bombastic";

const VOICE_KEY = "just-say-it:host-voice";
const PERSONA_KEY = "just-say-it:host-persona";
const RECENT_LIMIT = 10;
const TTS_FETCH_TIMEOUT_MS = 6000;
const LINE_PAUSE_MS = 220;

/** Longest one spoken line may take before we treat it as finished, so a stalled voice can't freeze the show. */
function lineWatchdogMs(text: string): number {
  return Math.max(12_000, 6_000 + text.length * 220);
}

const recentLines: string[] = [];

let generation = 0;
let resumeTimer: number | null = null;
let pauseTimer: number | null = null;
let cachedVoice: SpeechSynthesisVoice | null = null;
let audioUnlocked = false;
let pendingScript: {
  lines: string[];
  persona: HostPersona;
  onDone?: HostScriptDone;
  onLineEnd?: HostLineEnd;
  offset: number;
} | null = null;
let currentDone: HostScriptDone | null = null;

/**
 * Called when a host script stops being spoken:
 * - "finished": every line played (or the browser voice fallback gave up on it)
 * - "muted": host voice is off, nothing is read aloud
 * - "blocked": the browser won't play audio until someone taps the screen
 * Cancelled scripts (a new beat started) never report.
 */
export type HostScriptDone = (status: "finished" | "muted" | "blocked") => void;

/** Called after each script line has been read aloud (index within the full script). */
export type HostLineEnd = (index: number, line: string) => void;
let currentLineEnd: HostLineEnd | null = null;

function reportLineEnd(index: number, line: string) {
  if (!currentLineEnd) return;
  try {
    currentLineEnd(index, line);
  } catch {
    // Listener errors must never break the host voice.
  }
}

function reportDone(cb: HostScriptDone | null | undefined, status: "finished" | "muted" | "blocked") {
  if (!cb) return;
  try {
    cb(status);
  } catch {
    // Listener errors must never break the host voice.
  }
}
let currentListener: ((line: string | null) => void) | null = null;
let autoplayListener: ((blocked: boolean) => void) | null = null;
let activeAudio: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let activeAbort: AbortController | null = null;

export function hostVoiceKey() {
  return VOICE_KEY;
}

export function readHostVoiceOn() {
  if (typeof window === "undefined") return true;
  return window.localStorage.getItem(VOICE_KEY) !== "0";
}

export function persistHostVoiceOn(on: boolean) {
  if (typeof window === "undefined") return;
  if (on) window.localStorage.removeItem(VOICE_KEY);
  else window.localStorage.setItem(VOICE_KEY, "0");
}

export function readHostPersona(): HostPersona {
  if (typeof window === "undefined") return "classic";
  return window.localStorage.getItem(PERSONA_KEY) === "bombastic" ? "bombastic" : "classic";
}

export function persistHostPersona(persona: HostPersona) {
  if (typeof window === "undefined") return;
  if (persona === "classic") window.localStorage.removeItem(PERSONA_KEY);
  else window.localStorage.setItem(PERSONA_KEY, persona);
}

export function isHostAudioUnlocked(): boolean {
  return audioUnlocked;
}

export function setHostAutoplayListener(cb: ((blocked: boolean) => void) | null) {
  autoplayListener = cb;
}

function synth(): SpeechSynthesis | null {
  if (typeof window === "undefined") return null;
  return window.speechSynthesis ?? null;
}

function scoreVoice(voice: SpeechSynthesisVoice) {
  const name = voice.name.toLowerCase();
  const lang = voice.lang.toLowerCase().replace("_", "-");
  let score = 0;
  if (lang.startsWith("en")) score += 20;
  if (lang === "en-us" || lang.startsWith("en-us")) score += 8;
  if (voice.localService) score += 2;
  if (voice.default) score += 1;
  if (
    /(daniel|alex|aaron|samantha|tom|david|mark|fred|google us english|microsoft guy|microsoft aria|microsoft david|microsoft mark|natural|enhanced)/.test(
      name,
    )
  ) {
    score += 7;
  }
  if (/(compact|whisper|novelty|bad news|bells|cellos|zarvox|trinoids|boing|bubbles)/.test(name)) {
    score -= 25;
  }
  return score;
}

export function pickHostVoice(voices: SpeechSynthesisVoice[]) {
  const ranked = [...voices].sort((a, b) => scoreVoice(b) - scoreVoice(a));
  const best = ranked[0];
  if (!best || scoreVoice(best) < 20) return null;
  return best;
}

function refreshVoice() {
  const api = synth();
  if (!api) return;
  cachedVoice = pickHostVoice(api.getVoices());
}

/**
 * Pause-aware clock. While the VIP has the game paused, host speech is paused and every
 * watchdog / stall timer stops counting, so resuming continues exactly where it left off.
 */
let hostPaused = false;
let pausedAt = 0;
let pausedTotal = 0;
function voiceNow(): number {
  const base = hostPaused ? pausedAt : Date.now();
  return base - pausedTotal;
}
type VoiceTimer = { fn: () => void; due: number; id: number | null };
const voiceTimers = new Set<VoiceTimer>();
function setVoiceTimer(fn: () => void, ms: number): VoiceTimer {
  const t: VoiceTimer = { fn, due: voiceNow() + ms, id: null };
  voiceTimers.add(t);
  if (!hostPaused && typeof window !== "undefined") {
    t.id = window.setTimeout(() => {
      voiceTimers.delete(t);
      fn();
    }, Math.max(0, ms));
  }
  return t;
}
function clearVoiceTimer(t: VoiceTimer | null) {
  if (!t) return;
  if (t.id != null && typeof window !== "undefined") window.clearTimeout(t.id);
  voiceTimers.delete(t);
}
function armVoiceTimers() {
  if (typeof window === "undefined") return;
  for (const t of voiceTimers) {
    if (t.id != null) window.clearTimeout(t.id);
    t.id = window.setTimeout(() => {
      voiceTimers.delete(t);
      t.fn();
    }, Math.max(0, t.due - voiceNow()));
  }
}
function disarmVoiceTimers() {
  if (typeof window === "undefined") return;
  for (const t of voiceTimers) {
    if (t.id != null) window.clearTimeout(t.id);
    t.id = null;
  }
}

export function isHostVoicePaused() {
  return hostPaused;
}

/** VIP pause: freeze host speech (and its watchdogs) without losing the place. */
export function pauseHostVoice() {
  if (hostPaused || typeof window === "undefined") return;
  hostPaused = true;
  pausedAt = Date.now();
  disarmVoiceTimers();
  if (activeAudio) {
    try {
      activeAudio.pause();
    } catch {
      // Ignore
    }
  }
  const api = synth();
  try {
    api?.pause();
  } catch {
    // Ignore
  }
}

/** VIP resume: continue the same line from where it stopped. */
export function resumeHostVoice() {
  if (!hostPaused || typeof window === "undefined") return;
  pausedTotal += Date.now() - pausedAt;
  hostPaused = false;
  armVoiceTimers();
  if (activeAudio && activeAudio.src && !activeAudio.ended) {
    try {
      void activeAudio.play()?.catch(() => undefined);
    } catch {
      // Ignore
    }
  }
  const api = synth();
  try {
    if (api?.paused) api.resume();
  } catch {
    // Ignore
  }
}

let pauseResolver: (() => void) | null = null;
let pauseVoiceTimer: VoiceTimer | null = null;

function clearTimers() {
  if (typeof window === "undefined") return;
  if (resumeTimer != null) {
    window.clearInterval(resumeTimer);
    resumeTimer = null;
  }
  if (pauseTimer != null) {
    window.clearTimeout(pauseTimer);
    pauseTimer = null;
  }
  clearVoiceTimer(pauseVoiceTimer);
  pauseVoiceTimer = null;
  // Never leave a between-lines pause hanging: resolve it so the loop can notice it was cancelled.
  const pending = pauseResolver;
  pauseResolver = null;
  pending?.();
}

function stopAudioElement() {
  if (activeAbort) {
    try {
      activeAbort.abort();
    } catch {
      // Ignore abort errors
    }
    activeAbort = null;
  }
  if (activeAudio) {
    try {
      activeAudio.onended = null;
      activeAudio.onerror = null;
      activeAudio.pause();
      activeAudio.removeAttribute("src");
      activeAudio.load();
    } catch {
      // Ignore audio element errors
    }
  }
  if (activeObjectUrl) {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      // Ignore
    }
    activeObjectUrl = null;
  }
}

function ensureAudioElement(): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") return null;
  if (!activeAudio) {
    activeAudio = new Audio();
    activeAudio.preload = "auto";
  }
  return activeAudio;
}

/**
 * True while a script is being read aloud. A new script that arrives meanwhile waits
 * in line instead of cutting the host off mid-sentence.
 */
let scriptActive = false;
type QueuedScript = {
  lines: string[];
  enabled: boolean;
  onLine?: (line: string | null) => void;
  persona: HostPersona;
  onDone?: HostScriptDone;
  onLineEnd?: HostLineEnd;
};
let queuedScript: QueuedScript | null = null;

function playQueuedScript() {
  scriptActive = false;
  const next = queuedScript;
  if (!next) return;
  queuedScript = null;
  speakHost(next.lines, next.enabled, next.onLine, next.persona, next.onDone, next.onLineEnd);
}

export function cancelHostVoice() {
  scriptActive = false;
  queuedScript = null;
  generation += 1;
  pendingScript = null;
  currentDone = null;
  clearTimers();
  stopAudioElement();
  currentListener?.(null);
  const api = synth();
  if (!api) return;
  try {
    api.cancel();
  } catch {
    // Ignore browser speech errors
  }
}

export function primeHostVoice() {
  audioUnlocked = true;
  autoplayListener?.(false);
  refreshVoice();
  const api = synth();
  if (api && typeof api.addEventListener === "function") {
    api.addEventListener("voiceschanged", refreshVoice, { once: true });
  }
  ensureAudioElement();
  if (pendingScript && pendingScript.lines.length > 0) {
    const queued = pendingScript;
    pendingScript = null;
    speakHost(queued.lines, true, currentListener ?? undefined, queued.persona, queued.onDone, queued.onLineEnd, queued.offset);
  }
}

async function fetchNeuralAudio(
  text: string,
  persona: HostPersona,
  signal: AbortSignal,
): Promise<Blob | null> {
  if (typeof window === "undefined" || typeof fetch === "undefined") return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TTS_FETCH_TIMEOUT_MS);
  const onParentAbort = () => controller.abort();
  signal.addEventListener("abort", onParentAbort, { once: true });

  try {
    const params = new URLSearchParams({ text, persona });
    const res = await fetch(`/api/tts?${params.toString()}`, {
      method: "GET",
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.includes("audio/")) return null;
    const blob = await res.blob();
    return blob.size > 128 ? blob : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener("abort", onParentAbort);
  }
}

function playBlob(
  blob: Blob,
  myGen: number,
): Promise<"ended" | "autoplay-blocked" | "error"> {
  return new Promise((resolve) => {
    if (myGen !== generation) {
      resolve("ended");
      return;
    }
    const audio = ensureAudioElement();
    if (!audio) {
      resolve("error");
      return;
    }
    if (activeObjectUrl) {
      try {
        URL.revokeObjectURL(activeObjectUrl);
      } catch {
        // Ignore
      }
      activeObjectUrl = null;
    }
    const url = URL.createObjectURL(blob);
    activeObjectUrl = url;

    let watchdog: VoiceTimer | null = null;
    let stallCheck: number | null = null;
    const cleanup = () => {
      clearVoiceTimer(watchdog);
      if (stallCheck != null) window.clearInterval(stallCheck);
      stallCheck = null;
      audio.onended = null;
      audio.onerror = null;
      if (activeObjectUrl === url) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore
        }
        activeObjectUrl = null;
      }
    };

    audio.onended = () => {
      cleanup();
      resolve("ended");
    };
    audio.onerror = () => {
      cleanup();
      resolve("error");
    };

    audio.src = url;
    audio.volume = 1;
    audio.currentTime = 0;

    // Watchdogs: if the clip never fires "ended" (stalled download or decode), move on anyway.
    // The hard limit follows the clip's real length so a long line is never cut off.
    const giveUp = () => {
      cleanup();
      if (myGen === generation) {
        try {
          audio.pause();
        } catch {
          // Ignore
        }
      }
      resolve("ended");
    };
    const armHardLimit = (ms: number) => {
      clearVoiceTimer(watchdog);
      watchdog = setVoiceTimer(giveUp, ms);
    };
    armHardLimit(45_000);
    audio.onloadedmetadata = () => {
      const d = audio.duration;
      if (Number.isFinite(d) && d > 0) armHardLimit(d * 1000 + 6_000);
    };
    // Stall detector: playback position not moving for 7s (while not paused) means stuck.
    let lastTime = -1;
    let lastProgressAt = voiceNow();
    stallCheck = window.setInterval(() => {
      if (hostPaused) {
        lastProgressAt = voiceNow();
        return;
      }
      if (myGen !== generation) {
        cleanup();
        resolve("ended");
        return;
      }
      if (audio.currentTime !== lastTime) {
        lastTime = audio.currentTime;
        lastProgressAt = voiceNow();
      } else if (voiceNow() - lastProgressAt > 7_000) {
        giveUp();
      }
    }, 1000);

    const playPromise = hostPaused ? null : audio.play();
    if (hostPaused) {
      // Started while the VIP had the game paused: wait, resumeHostVoice plays it.
      audioUnlocked = true;
    }
    if (playPromise && typeof playPromise.then === "function") {
      playPromise
        .then(() => {
          audioUnlocked = true;
          autoplayListener?.(false);
        })
        .catch((err: unknown) => {
          cleanup();
          const name = err && typeof err === "object" && "name" in err ? String((err as { name: unknown }).name) : "";
          if (name === "NotAllowedError") {
            resolve("autoplay-blocked");
          } else {
            resolve("error");
          }
        });
    }
  });
}

function speakLineWithBrowserFallback(
  text: string,
  persona: HostPersona,
  myGen: number,
): Promise<void> {
  return new Promise((resolve) => {
    const api = synth();
    if (!api || typeof SpeechSynthesisUtterance === "undefined" || myGen !== generation) {
      resolve();
      return;
    }
    refreshVoice();

    // Chrome speech synthesis pause workaround
    if (typeof window !== "undefined" && resumeTimer == null) {
      resumeTimer = window.setInterval(() => {
        if (myGen !== generation) {
          clearTimers();
          return;
        }
        try {
          if (api.paused && !hostPaused) api.resume();
        } catch {
          // Ignore
        }
      }, 3000);
    }

    const utter = new SpeechSynthesisUtterance(text);
    if (cachedVoice) utter.voice = cachedVoice;
    utter.lang = cachedVoice?.lang || "en-US";
    utter.rate = persona === "bombastic" ? 1.0 : 1.05;
    utter.pitch = persona === "bombastic" ? 0.92 : 1.0;
    utter.volume = 1;
    let settled = false;
    const watchdog = setVoiceTimer(() => finish(), lineWatchdogMs(text));
    function finish() {
      if (settled) return;
      settled = true;
      clearVoiceTimer(watchdog);
      resolve();
    }
    utter.onend = () => finish();
    utter.onerror = () => finish();
    try {
      api.speak(utter);
      if (hostPaused) api.pause();
    } catch {
      finish();
    }
  });
}

function waitPause(ms: number, myGen: number): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || myGen !== generation) {
      resolve();
      return;
    }
    pauseResolver = resolve;
    const timer = setVoiceTimer(() => {
      if (pauseTimer != null) window.clearTimeout(pauseTimer);
      pauseTimer = null;
      if (pauseResolver === resolve) pauseResolver = null;
      resolve();
    }, ms);
    pauseTimer = 1;
    pauseVoiceTimer = timer;
  });
}

export function speakHost(
  lines: string[],
  enabled: boolean,
  onLine?: (line: string | null) => void,
  persona: HostPersona = readHostPersona(),
  onDone?: HostScriptDone,
  onLineEnd?: HostLineEnd,
  offset = 0,
  interrupt = false,
) {
  if (scriptActive && !interrupt && offset === 0 && typeof window !== "undefined") {
    // Let the host finish what he's saying; only the newest waiting script is kept.
    queuedScript = { lines, enabled, onLine, persona, onDone, onLineEnd };
    return;
  }
  currentListener = onLine ?? null;
  cancelHostVoice();
  scriptActive = enabled && typeof window !== "undefined";
  currentDone = onDone ?? null;
  currentLineEnd = onLineEnd ?? null;
  const clean = lines.map((line) => line.trim()).filter(Boolean);
  if (clean.length === 0) {
    const cb = currentDone;
    currentDone = null;
    scriptActive = false;
    reportDone(cb, "finished");
    playQueuedScript();
    return;
  }

  // Always show the first quip on the subtitle banner even if audio is muted
  if (!enabled) {
    onLine?.(clean[0] ?? null);
    const cb = currentDone;
    currentDone = null;
    scriptActive = false;
    reportDone(cb, "muted");
    playQueuedScript();
    return;
  }

  if (typeof window === "undefined") {
    onLine?.(clean[0] ?? null);
    return;
  }

  const myGen = generation;
  const abort = new AbortController();
  activeAbort = abort;

  // Last-resort guard: if this script never finishes (a line stalled and its own watchdog
  // failed, or anything unexpected), release it so the next script can be read.
  const estimate = clean.reduce((sum, line) => sum + lineWatchdogMs(line) + TTS_FETCH_TIMEOUT_MS + LINE_PAUSE_MS, 0) + 10_000;
  let guard: VoiceTimer | null = null;
  const releaseGuard = () => clearVoiceTimer(guard);
  guard = setVoiceTimer(() => {
    if (myGen !== generation) return;
    generation += 1;
    clearTimers();
    stopAudioElement();
    try {
      synth()?.cancel();
    } catch {
      // Ignore
    }
    onLine?.(null);
    const cb = currentDone;
    currentDone = null;
    reportDone(cb, "finished");
    playQueuedScript();
  }, estimate);

  // Show the first line immediately on the subtitle banner while neural audio loads
  onLine?.(clean[0] ?? null);

  void (async () => {
   try {
    // Prefetch first line immediately; prefetch next line while current line plays
    let nextFetch: Promise<Blob | null> = fetchNeuralAudio(clean[0]!, persona, abort.signal);

    for (let idx = 0; idx < clean.length; idx += 1) {
      if (myGen !== generation) return;
      const text = clean[idx]!;
      const currentFetch = nextFetch;
      if (idx + 1 < clean.length) {
        nextFetch = fetchNeuralAudio(clean[idx + 1]!, persona, abort.signal);
      }

      const blob = await currentFetch;
      if (myGen !== generation) return;

      onLine?.(text);

      if (blob) {
        const outcome = await playBlob(blob, myGen);
        if (myGen !== generation) return;
        if (outcome === "autoplay-blocked") {
          pendingScript = {
            lines: clean.slice(idx),
            persona,
            onDone: currentDone ?? undefined,
            onLineEnd: currentLineEnd ?? undefined,
            offset: offset + idx,
          };
          autoplayListener?.(true);
          onLine?.(null);
          scriptActive = false;
          releaseGuard();
          reportDone(currentDone, "blocked");
          return;
        }
        if (outcome === "error") {
          await speakLineWithBrowserFallback(text, persona, myGen);
        }
      } else {
        // Neural TTS unavailable or timed out -> seamless browser fallback
        if (!audioUnlocked) {
          pendingScript = {
            lines: clean.slice(idx),
            persona,
            onDone: currentDone ?? undefined,
            onLineEnd: currentLineEnd ?? undefined,
            offset: offset + idx,
          };
          autoplayListener?.(true);
          onLine?.(null);
          scriptActive = false;
          releaseGuard();
          reportDone(currentDone, "blocked");
          return;
        }
        await speakLineWithBrowserFallback(text, persona, myGen);
      }

      if (myGen !== generation) return;
      reportLineEnd(offset + idx, text);
      if (idx + 1 < clean.length) {
        await waitPause(LINE_PAUSE_MS, myGen);
      }
    }

    if (myGen === generation) {
      clearTimers();
      releaseGuard();
      onLine?.(null);
      const cb = currentDone;
      currentDone = null;
      reportDone(cb, "finished");
      playQueuedScript();
    }
   } catch {
    // An unexpected error must never freeze the host: finish this script and read the next.
    if (myGen === generation) {
      clearTimers();
      releaseGuard();
      onLine?.(null);
      const cb = currentDone;
      currentDone = null;
      reportDone(cb, "finished");
      playQueuedScript();
    }
   }
  })();
}

function hashKey(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function pick<T>(key: string, items: readonly T[]): T {
  const start = hashKey(key) % items.length;
  for (let offset = 0; offset < items.length; offset += 1) {
    const candidate = items[(start + offset) % items.length]!;
    const text = String(candidate);
    if (!recentLines.includes(text)) {
      recentLines.push(text);
      if (recentLines.length > RECENT_LIMIT) recentLines.shift();
      return candidate;
    }
  }
  return items[start]!;
}

function rankedPlayers(players: PublicPlayer[]) {
  return [...players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

function spokenAnswer(text: string): string {
  // Empty means the answer is still hidden on this screen (not the host screen).
  if (text === "") return "";
  const trimmed = text.trim();
  if (!trimmed || trimmed === "…") return "absolute radio silence";
  return trimmed;
}

export function hostJoinLine(name: string, persona: HostPersona = readHostPersona()): string {
  if (persona === "bombastic") {
    return pick(`join-b:${name}`, [
      `${name} just walked in! Huge addition, folks. Tremendous!`,
      `Look who showed up — ${name}! The crowd is going wild!`,
      `${name} is in the building. Ratings just went through the roof!`,
    ]);
  }
  return pick(`join-c:${name}`, [
    `Oh look, ${name} is here. Lower your expectations accordingly.`,
    `${name} just joined. Somebody hide the good snacks.`,
    `Welcome ${name}. Try to act like you've been to a party before.`,
    `${name} is in! Finally, someone to blame when the jokes bomb.`,
    `Hey ${name}! Grab a seat, warm up those thumbs.`,
    `${name} has entered the arena. God help us all.`,
  ]);
}

export function hostHurryLine(persona: HostPersona = readHostPersona()): string {
  if (persona === "bombastic") {
    return pick("hurry-b", [
      "Fifteen seconds left! Wrap it up, folks, make it punchy!",
      "Clock is ticking, people! Lock in those tremendous answers!",
    ]);
  }
  return pick("hurry-c", [
    "Fifteen seconds left! Stop overthinking it, nobody's handing out Pulitzers tonight.",
    "Hurry it up, people! Fifteen seconds! Type something weird and pray.",
    "Ten-ish seconds! If your thumb isn't moving, you're about to look real silly.",
  ]);
}

/** 45 original ways for the host to call for votes, rotated so none repeats until all are used. */
export const VOTE_CUES: readonly string[] = [
  "Vote now on your devices",
  "Grab those devices and vote, people!",
  "Thumbs out, devices up, it's voting time!",
  "Time to vote! Pick your favorite on your device.",
  "The ballots are open. Vote on your devices!",
  "Alright, judges, tap the funnier answer on your devices.",
  "Devices out! Somebody's about to win points, so vote!",
  "Make your choice on your device. Choose wisely, or at least quickly.",
  "Voting time! Let your device do the talking.",
  "Cast your vote on your device before I start judging you.",
  "Okay, comedy critics, vote on your devices!",
  "Pick a winner on your device. No pressure, just eternal glory.",
  "Your devices are ready, your opinions are questionable. Vote!",
  "It's time to vote! Tap the answer that made you snort.",
  "Lock in your vote on your device, folks!",
  "Go on, vote on your devices. I believe in you, mostly.",
  "The votes are open! Tap your pick on your device.",
  "Choose the funniest one on your device. Choose!",
  "Voting is open! Fingers ready, devices ready, go!",
  "Tell us which answer wins. Vote on your devices!",
  "Everybody who can vote, vote on your device now!",
  "Time to pick sides. Vote on your devices!",
  "Your device, your vote, your questionable taste. Go!",
  "Tap tap tap! Vote on your devices, people!",
  "Which one's funnier? Settle it on your device!",
  "The polls are open! Vote on your device!",
  "Make it official and vote on your devices!",
  "Vote on your device, and may the funniest answer win!",
  "Alright, tap the answer you'd actually laugh at. Vote on your devices!",
  "Devices up! It's time to vote!",
  "Pick one on your device. Don't overthink it, you'll hurt yourself.",
  "Voting time! Show those answers some love on your devices.",
  "Cast your vote on your device, comedy fans!",
  "Decide now! Vote on your devices!",
  "The audience has spoken, or will, once you vote on your devices.",
  "Grab your device and vote for the answer that got you!",
  "It's judgment time! Vote on your devices!",
  "One tap, one vote, one very smug winner. Vote on your devices!",
  "Vote on your device before the suspense gets awkward.",
  "Your vote matters, kind of. Vote on your devices!",
  "Pick your favorite on your device, and no bribing the host!",
  "Voting is live! Tap your choice on your device!",
  "Alright, voters, make your pick on your devices!",
  "Time to crown a winner. Vote on your devices!",
  "Go ahead and vote on your devices. The points are waiting!",
];

let voteCueDeck: string[] = [];
let lastVoteCue: string | null = null;
const voteCueByBeat = new Map<string, string>();

function shuffleCues(items: readonly string[]): string[] {
  const deck = [...items];
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck;
}

/** Next vote call: cycles through all 45 before any repeat, never the same twice in a row across cycles. */
export function nextVoteCue(): string {
  if (voteCueDeck.length === 0) {
    voteCueDeck = shuffleCues(VOTE_CUES);
    // Don't start a new cycle with the line that ended the last one.
    if (voteCueDeck.length > 1 && voteCueDeck[voteCueDeck.length - 1] === lastVoteCue) {
      [voteCueDeck[0], voteCueDeck[voteCueDeck.length - 1]] = [voteCueDeck[voteCueDeck.length - 1]!, voteCueDeck[0]!];
    }
  }
  const cue = voteCueDeck.pop()!;
  lastVoteCue = cue;
  return cue;
}

/** Test helper: start the vote-cue rotation from scratch. */
export function resetVoteCues() {
  voteCueDeck = [];
  lastVoteCue = null;
  voteCueByBeat.clear();
}

function voteCueForBeat(beat: string): string {
  const cached = voteCueByBeat.get(beat);
  if (cached) return cached;
  const cue = nextVoteCue();
  voteCueByBeat.set(beat, cue);
  if (voteCueByBeat.size > 50) {
    const oldest = voteCueByBeat.keys().next().value;
    if (oldest !== undefined) voteCueByBeat.delete(oldest);
  }
  return cue;
}

export function hostBeatKey(room: PublicRoom): string {
  const p = room.phase;
  switch (p.name) {
    case "lobby":
      return `lobby:${room.code}`;
    case "intro":
    case "writing":
    case "score":
      return `${p.name}:${p.roundIndex}`;
    case "vote":
    case "reveal":
      return `${p.name}:${p.roundIndex}:${p.matchupIndex}:${room.matchup?.prompt ?? ""}`;
    case "round3":
      return "round3";
    case "final":
      return `final:${room.players.map((pl) => `${pl.id}=${pl.score}`).join(",")}`;
  }
}

export function hostScript(room: PublicRoom, persona: HostPersona = readHostPersona()): string[] {
  const p = room.phase;
  const key = `${persona}:${hostBeatKey(room)}`;

  if (p.name === "lobby") {
    if (persona === "bombastic") {
      return [
        `Welcome to Just Say It! Room code ${room.code.split("").join(" ")}. Scan the QR, grab your phones, it's going to be HUGE!`,
      ];
    }
    return [
      pick(key, [
        `Welcome to Just Say It! I'm your host. Grab your phones, scan that QR code, or punch in ${room.code.split("").join(" ")}.`,
        `Hey everybody, welcome to Just Say It! Room code ${room.code.split("").join(" ")}. Get in here before I start judging your outfits.`,
      ]),
    ];
  }

  if (p.name === "intro") {
    const idx = p.roundIndex;
    if (persona === "bombastic") {
      const pts = room.round?.pointsPerVote ?? 100;
      return [`${room.round?.title ?? `Round ${idx + 1}`}! ${pts} points a vote — massive points, folks! Get ready!`];
    }
    if (idx === 0) {
      return [
        pick(key, [
          "Round One! Yellow! You're each getting four prompts on your phone. Hundred points a vote, double if you sweep the room. Let's see what you've got.",
          "Alright, Round One! Four prompts each, one hundred points per vote. Be funny, be weird, just don't be boring.",
        ]),
      ];
    }
    if (idx === 1) {
      return [
        pick(key, [
          "Round Two! Green! Points are doubled to two hundred a vote. If you bombed Round One, here's your redemption arc.",
          "Welcome to Round Two! Two hundred points per vote, four fresh prompts. Time to actually try, people.",
        ]),
      ];
    }
    return [
      pick(key, [
        "Round Three! Purple! Three hundred points per vote, and this time the prompts are about you. Every player gets roasted.",
        "It's Round Three! Prompts about every contestant, three hundred points a pop. Everything is still up for grabs!",
      ]),
    ];
  }

  if (p.name === "writing") {
    if (p.roundIndex >= 2) {
      const n = room.players.length;
      return [
        `Look at your phones! ${n} prompts, one about each of you, including yourself. Be funny about your friends, and about yourself.`,
      ];
    }
    if (persona === "bombastic") {
      return ["Check your phones! Four prompts each — write the best answers anybody has ever seen!"];
    }
    return [
      pick(key, [
        "Look at your phones! Four prompts waiting for you. Say whatever makes the room laugh.",
        "Thumbs up, people! Answer all four prompts on your phone. No pressure, everyone's just silently judging you.",
        "Four prompts on your device. Give us comedy gold, or at least something slightly unhinged.",
      ]),
    ];
  }

  if (p.name === "vote" && room.matchup) {
    const m = room.matchup;
    // One of 45 voting cues, picked once per matchup so the spoken line and banner match.
    const voteCue = voteCueForBeat(hostBeatKey(room));
    if (m.choices && m.choices.length > 0) {
      const lines = m.choices.map((choice, index) => `${index === 0 ? "Answer" : "Or answer"} ${index + 1}: ${spokenAnswer(choice.text)}`);
      return [m.prompt, ...lines, voteCue];
    }
    return [m.prompt, `Answer A: ${spokenAnswer(m.aText)}`, `Or Answer B: ${spokenAnswer(m.bText)}`, voteCue];
  }

  if (p.name === "reveal") {
    // No host commendation or commentary after a matchup's points are awarded.
    return [];
  }

  if (p.name === "score") {
    const ranked = rankedPlayers(room.players);
    const leader = ranked[0];
    const last = ranked[ranked.length - 1];
    if (!leader) return ["Let's check those scores!"];
    if (persona === "bombastic") {
      return [`Look at the scoreboard! ${leader.name} is leading with ${leader.score} points — totally dominating!`];
    }
    if (last && last.id !== leader.id && ranked.length >= 2) {
      return [
        pick(key, [
          `Scoreboard check! ${leader.name} is out in front with ${leader.score} points. And ${last.name}, hey, at least you're participating.`,
          `${leader.name} sits on top with ${leader.score} points! Meanwhile ${last.name} is bringing up the rear at ${last.score}. Plenty of time for a miracle!`,
          `Look at ${leader.name} flexing in first place with ${leader.score} points. ${last.name}, maybe start bribing the voters.`,
        ]),
      ];
    }
    return [`${leader.name} is in the lead with ${leader.score} points!`];
  }

  if (p.name === "round3") {
    return persona === "bombastic"
      ? ["Round three is in the books! Get ready for the greatest podium in history!"]
      : ["That wraps up Round Three! Drumroll please, let's see who actually won this thing."];
  }

  if (p.name === "final") {
    const ranked = rankedPlayers(room.players);
    const winner = ranked[0];
    if (!winner) return ["That's the game! Thanks for playing Just Say It!"];
    if (persona === "bombastic") {
      return [
        `${winner.name} wins Just Say It with ${winner.score} points! A historic victory, folks! Truly tremendous!`,
      ];
    }
    return [
      pick(key, [
        `${winner.name} wins Just Say It with ${winner.score} points! Everybody else, better luck next game night.`,
        `Crown ${winner.name} the champion of Just Say It with ${winner.score} points! Great game, everybody — same time next week?`,
      ]),
    ];
  }

  return [];
}
