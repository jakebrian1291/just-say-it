import type { PublicMatchup, PublicPlayer, PublicRoom } from "./types.ts";

const VOICE_KEY = "just-say-it:host-voice";
const RECENT_LIMIT = 8;

const recentLines: string[] = [];

let generation = 0;
let resumeTimer: number | null = null;
let cachedVoice: SpeechSynthesisVoice | null = null;
let primed = false;
let pendingScript: string[] | null = null;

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
  if (/(daniel|david|alex|fred|mark|aaron|tom|google us english|microsoft david|microsoft mark|microsoft guy)/.test(name)) {
    score += 6;
  }
  if (/(compact|whisper|novelty|bad news|bells|cellos|zarvox|trinoids)/.test(name)) score -= 20;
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

function clearResumeTimer() {
  if (resumeTimer == null || typeof window === "undefined") return;
  window.clearInterval(resumeTimer);
  resumeTimer = null;
}

export function cancelHostVoice() {
  generation += 1;
  pendingScript = null;
  clearResumeTimer();
  const api = synth();
  if (!api) return;
  try {
    api.cancel();
  } catch {
    // Some browsers throw if speech was never started.
  }
}

function speakNow(script: string[], token: number) {
  const api = synth();
  if (!api || token !== generation) return;
  refreshVoice();
  clearResumeTimer();
  resumeTimer = window.setInterval(() => {
    if (token !== generation) return;
    if (api.speaking) api.resume();
  }, 7000);

  const speakAt = (index: number) => {
    if (token !== generation) return;
    const text = script[index];
    if (!text) {
      clearResumeTimer();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = 1.12;
    utterance.pitch = 0.92;
    utterance.volume = 1;
    if (cachedVoice) {
      try {
        utterance.voice = cachedVoice;
      } catch {
        // Keep the browser default if this voice cannot be attached.
      }
    }
    utterance.onend = () => speakAt(index + 1);
    utterance.onerror = () => {
      if (token === generation) clearResumeTimer();
    };
    api.speak(utterance);
  };

  speakAt(0);
}

export function primeHostVoice() {
  const api = synth();
  if (!api) return;
  const first = !primed;
  primed = true;
  refreshVoice();
  if (first && typeof api.addEventListener === "function") {
    api.addEventListener("voiceschanged", refreshVoice);
  }
}

export function speakHost(script: string[], enabled: boolean) {
  cancelHostVoice();
  if (!enabled || script.length === 0) return;
  const api = synth();
  if (!api) return;
  if (!primed) {
    pendingScript = script;
    return;
  }
  const token = generation;
  const voices = api.getVoices();
  if (voices.length === 0) {
    const onVoices = () => {
      api.removeEventListener("voiceschanged", onVoices);
      if (token !== generation) return;
      speakNow(script, token);
    };
    api.addEventListener("voiceschanged", onVoices);
    window.setTimeout(() => {
      api.removeEventListener("voiceschanged", onVoices);
      if (token !== generation) return;
      speakNow(script, token);
    }, 250);
    return;
  }
  window.setTimeout(() => speakNow(script, token), 30);
}

function hashSeed(seed: string) {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function pickLine(pool: string[], seed: string) {
  if (pool.length === 0) return "";
  const start = hashSeed(seed) % pool.length;
  for (let offset = 0; offset < pool.length; offset += 1) {
    const line = pool[(start + offset) % pool.length];
    if (line && !recentLines.includes(line)) {
      recentLines.push(line);
      if (recentLines.length > RECENT_LIMIT) recentLines.shift();
      return line;
    }
  }
  const fallback = pool[start] ?? pool[0] ?? "";
  recentLines.push(fallback);
  if (recentLines.length > RECENT_LIMIT) recentLines.shift();
  return fallback;
}

function spokenAnswer(text: string) {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned || cleaned === "…") return "no answer, which is a choice";
  return cleaned;
}

function leaderLine(players: PublicPlayer[]) {
  const ranked = [...players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const first = ranked[0];
  if (!first) return "Nobody scored. The podium is filing a complaint.";
  const tied = ranked.filter((player) => player.score === first.score);
  if (tied.length > 1) {
    const names = tied.map((player) => player.name).join(" and ");
    return `${names} are tied at the top with ${first.score}! Nobody blink!`;
  }
  return `${first.name} leads with ${first.score}! The rest of you, start writing fan fiction about a comeback!`;
}

function winnerLine(players: PublicPlayer[]) {
  const ranked = [...players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const first = ranked[0];
  if (!first) return "The podium is empty. History will be confused.";
  const tied = ranked.filter((player) => player.score === first.score);
  if (tied.length > 1) {
    const names = tied.map((player) => player.name).join(" and ");
    return `We have a tie at the top! ${names} share the crown with ${first.score} points! Just Say It forever!`;
  }
  return `${first.name} wins Just Say It with ${first.score} points! Take a bow, you magnificent menace!`;
}

const INTRO_LINES: Record<number, string[]> = {
  0: [
    "Round one! Yellow! A hundred a vote! Warm up those brains, the room is already judging!",
    "Yellow round! Four prompts each! A hundred points a vote! Just say it like you mean it!",
    "Here comes yellow! A hundred a vote! First laughs set the tone, so make them loud!",
  ],
  1: [
    "Green round! Every vote is worth two hundred! The nice answers can sit down!",
    "Round two! Green! Two hundred a vote! Double the points, double the nerve!",
    "Green means business! Two hundred a vote! Bring a sharper punchline!",
  ],
  2: [
    "Purple round! Harder prompts, three hundred a vote! Weird, specific, and proud of it!",
    "Round three! Purple! Three hundred a vote! Easy answers will not survive this room!",
    "The hard round is here! Purple! Three hundred a vote! Imagination, or bust!",
  ],
};

const WRITING_LINES = [
  "Phones up! Four prompts! Just say it before the clock starts roasting you!",
  "Writing time! Four answers! Make them strange, make them specific, make them sing!",
  "The prompts are live! Four each! Do not freeze, the room can smell hesitation!",
  "Go, go, go! Four prompts! A safe answer is just a slower way to lose!",
];

const VOTE_FRAMES = [
  "Hold onto your seats! Here comes the prompt!",
  "Quiet in the cheap seats! The next showdown is up!",
  "Two answers enter! Only one gets the roar!",
  "Listen close, living room! This one needs a verdict!",
  "The room decides now! Hear both, then pick a side!",
];

const UNANIMOUS_LINES = [
  "TOTAL LANDSLIDE! Everybody's saying it — Just Say It! Doubled points!",
  "TOTAL LANDSLIDE! The whole room said Just Say It! Those points just doubled!",
  "Unanimous! TOTAL LANDSLIDE! Just Say It, and the scoreboard felt that!",
];

const BIG_WIN_LINES = [
  "That is a big win! The other answer barely got a postcard!",
  "Blowout! One answer owned the room and the other answer needs a minute!",
  "Huge! The votes came in like a marching band!",
];

const CLOSE_LINES = [
  "Nail-biter! That was close enough to fog the scoreboard!",
  "By a whisker! Somebody in this room just aged a year!",
  "Too close! One vote decided the whole drama!",
];

const TIE_LINES = [
  "Split decision! Both answers keep the votes! Nobody gets to gloat!",
  "Tie! The room could not pick, so both answers walk away paid!",
  "Dead heat! Shake hands, glare politely, and move on!",
];

const SCORE_FRAMES = [
  "Scoreboard time! Let's see who the room actually loves!",
  "Points are in! Try to look surprised!",
  "The board has spoken! Some of you should sit down!",
];

export function hostBeatKey(room: PublicRoom) {
  const phase = room.phase;
  if (phase.name === "vote" || phase.name === "reveal") {
    const prompt = room.matchup?.prompt ?? "";
    return `${phase.name}:${phase.roundIndex}:${phase.matchupIndex}:${prompt}`;
  }
  if (phase.name === "intro" || phase.name === "writing" || phase.name === "score") {
    return `${phase.name}:${phase.roundIndex}`;
  }
  if (phase.name === "final") {
    const winner = [...room.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))[0];
    return `final:${winner?.name ?? "none"}:${winner?.score ?? 0}`;
  }
  return phase.name;
}

export function hostScript(room: PublicRoom): string[] {
  const phase = room.phase;
  const seed = hostBeatKey(room);

  if (phase.name === "intro") {
    const pool = INTRO_LINES[phase.roundIndex] ?? INTRO_LINES[0] ?? [];
    return [pickLine(pool, seed)];
  }

  if (phase.name === "writing") {
    return [pickLine(WRITING_LINES, seed)];
  }

  if (phase.name === "vote" && room.matchup) {
    return [
      pickLine(VOTE_FRAMES, seed),
      `The prompt: ${room.matchup.prompt}`,
      `Answer A: ${spokenAnswer(room.matchup.aText)}`,
      `Answer B: ${spokenAnswer(room.matchup.bText)}`,
    ];
  }

  if (phase.name === "reveal" && room.matchup) {
    return [revealLine(room.matchup, seed)];
  }

  if (phase.name === "score") {
    return [pickLine(SCORE_FRAMES, seed), leaderLine(room.players)];
  }

  if (phase.name === "final") {
    return [winnerLine(room.players)];
  }

  return [];
}

function revealLine(matchup: PublicMatchup, seed: string) {
  if (matchup.unanimous) return pickLine(UNANIMOUS_LINES, seed);
  if (matchup.tie) return pickLine(TIE_LINES, seed);
  const gap = Math.abs(matchup.votesA - matchup.votesB);
  if (gap <= 1) return pickLine(CLOSE_LINES, seed);
  return pickLine(BIG_WIN_LINES, seed);
}

export function resetHostLinesForTest() {
  recentLines.length = 0;
}
