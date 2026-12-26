import type { PublicMatchup, PublicPlayer, PublicRoom } from "./types.ts";

export type HostPersona = "classic" | "bombastic";

const VOICE_KEY = "just-say-it:host-voice";
const PERSONA_KEY = "just-say-it:host-persona";
const RECENT_LIMIT = 10;
const TTS_FETCH_TIMEOUT_MS = 6000;
const LINE_PAUSE_MS = 220;

const recentLines: string[] = [];

let generation = 0;
let resumeTimer: number | null = null;
let pauseTimer: number | null = null;
let cachedVoice: SpeechSynthesisVoice | null = null;
let audioUnlocked = false;
let pendingScript: { lines: string[]; persona: HostPersona } | null = null;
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

export function cancelHostVoice() {
  generation += 1;
  pendingScript = null;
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
    speakHost(queued.lines, true, currentListener ?? undefined, queued.persona);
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

    const cleanup = () => {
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

    const playPromise = audio.play();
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
          if (api.paused) api.resume();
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
    utter.onend = () => resolve();
    utter.onerror = () => resolve();
    try {
      api.speak(utter);
    } catch {
      resolve();
    }
  });
}

function waitPause(ms: number, myGen: number): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || myGen !== generation) {
      resolve();
      return;
    }
    pauseTimer = window.setTimeout(() => {
      pauseTimer = null;
      resolve();
    }, ms);
  });
}

export function speakHost(
  lines: string[],
  enabled: boolean,
  onLine?: (line: string | null) => void,
  persona: HostPersona = readHostPersona(),
) {
  currentListener = onLine ?? null;
  cancelHostVoice();
  const clean = lines.map((line) => line.trim()).filter(Boolean);
  if (clean.length === 0) return;

  // Always show the first quip on the subtitle banner even if audio is muted
  if (!enabled) {
    onLine?.(clean[0] ?? null);
    return;
  }

  if (typeof window === "undefined") {
    onLine?.(clean[0] ?? null);
    return;
  }

  const myGen = generation;
  const abort = new AbortController();
  activeAbort = abort;

  // Show the first line immediately on the subtitle banner while neural audio loads
  onLine?.(clean[0] ?? null);

  void (async () => {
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
          pendingScript = { lines: clean.slice(idx), persona };
          autoplayListener?.(true);
          onLine?.(null);
          return;
        }
        if (outcome === "error") {
          await speakLineWithBrowserFallback(text, persona, myGen);
        }
      } else {
        // Neural TTS unavailable or timed out -> seamless browser fallback
        if (!audioUnlocked) {
          pendingScript = { lines: clean.slice(idx), persona };
          autoplayListener?.(true);
          onLine?.(null);
          return;
        }
        await speakLineWithBrowserFallback(text, persona, myGen);
      }

      if (myGen !== generation) return;
      if (idx + 1 < clean.length) {
        await waitPause(LINE_PAUSE_MS, myGen);
      }
    }

    if (myGen === generation) {
      clearTimers();
      onLine?.(null);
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

function classicReveal(room: PublicRoom, m: PublicMatchup): string[] {
  const aName = m.aName ?? "Player A";
  const bName = m.bName ?? "Player B";
  const aWins = m.votesA > m.votesB;
  const winner = aWins ? aName : bName;
  const loser = aWins ? bName : aName;
  const winPts = aWins ? (m.pointsA ?? 0) : (m.pointsB ?? 0);
  const loseVotes = aWins ? m.votesB : m.votesA;
  const diff = Math.abs(m.votesA - m.votesB);
  const key = `rev-c:${room.code}:${m.prompt}:${m.votesA}-${m.votesB}`;

  if (m.unanimous) {
    return [
      pick(key, [
        `BOOM! JUST SAY IT! A total sweep for ${winner}, doubling up to ${winPts} points! ${loser}, maybe pretend your phone died.`,
        `UNANIMOUS! JUST SAY IT! ${winner} takes every single vote and pockets ${winPts} points! Brutal stuff for ${loser}.`,
        `OH! JUST SAY IT! ${winner} just swept the entire room for ${winPts} points! Somebody check on ${loser}.`,
      ]),
    ];
  }

  if (m.tie) {
    return [
      pick(key, [
        `It's a dead tie between ${aName} and ${bName}. Congratulations, you're equally funny. Or equally terrible.`,
        `Split right down the middle! ${aName} and ${bName} both take the points and zero bragging rights.`,
      ]),
    ];
  }

  if (loseVotes === 0) {
    return [
      pick(key, [
        `${winner} takes it with ${winPts} points! Meanwhile ${loser} got zero votes. Not even a pity click.`,
        `Ouch. ${loser} walks away with a big fat zero while ${winner} cruises to ${winPts} points.`,
      ]),
    ];
  }

  if (diff === 1) {
    return [
      pick(key, [
        `Ooh, a nail-biter! ${winner} squeaks past ${loser} by a single vote for ${winPts} points.`,
        `Close one! ${winner} edges out ${loser} by one vote. Somebody in this room owes somebody a drink.`,
      ]),
    ];
  }

  return [
    pick(key, [
      `${winner} takes the matchup over ${loser} for ${winPts} points. Nicely done.`,
      `The people have spoken! ${winner} beats ${loser} and grabs ${winPts} points.`,
      `${winner} gets the nod over ${loser}, banking ${winPts} points. Keep it rolling!`,
    ]),
  ];
}

function bombasticReveal(room: PublicRoom, m: PublicMatchup): string[] {
  const aName = m.aName ?? "Player A";
  const bName = m.bName ?? "Player B";
  const aWins = m.votesA > m.votesB;
  const winner = aWins ? aName : bName;
  const winPts = aWins ? (m.pointsA ?? 0) : (m.pointsB ?? 0);

  if (m.unanimous) {
    return [
      `LANDSLIDE! A total Just Say It sweep for ${winner}! Doubled to ${winPts} points — nobody has ever seen numbers like this!`,
    ];
  }
  if (m.tie) {
    return [`A dead tie between ${aName} and ${bName}! Unbelievable, folks, truly historic!`];
  }
  return [`${winner} wins big with ${winPts} points! Huge victory, tremendous!`];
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
        "Round Three! Purple! Three hundred points per vote and the prompts just got weirder. Leave it all on the field.",
        "It's Round Three! Three hundred points a pop and extra-spicy creative prompts. Everything is still up for grabs!",
      ]),
    ];
  }

  if (p.name === "writing") {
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
    const voteCue =
      persona === "bombastic"
        ? "Vote on your phones right now, folks!"
        : pick(`vc:${key}`, [
            "Vote now on your phones, people.",
            "Pick your favorite on your device!",
            "Cast your votes! No bribery allowed.",
            "Vote now! Reward comedy, punish mediocrity.",
          ]);
    return [m.prompt, `Answer A: ${spokenAnswer(m.aText)}`, `Or Answer B: ${spokenAnswer(m.bText)}`, voteCue];
  }

  if (p.name === "reveal" && room.matchup) {
    return persona === "bombastic" ? bombasticReveal(room, room.matchup) : classicReveal(room, room.matchup);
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
