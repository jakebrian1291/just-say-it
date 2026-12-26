import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import type { HostPersona } from "./host-voice";

const MAX_TEXT_LENGTH = 400;
const MAX_CACHE_ENTRIES = 60;
const MAX_CACHE_BYTES = 8 * 1024 * 1024; // 8 MB hard cap for Render 512 MB tier
const SYNTH_TIMEOUT_MS = 5500;

export const VOICE_CONFIG: Record<
  HostPersona,
  { voice: string; rate: string; pitch: string }
> = {
  classic: {
    voice: "en-US-ChristopherNeural",
    rate: "+6%",
    pitch: "+0Hz",
  },
  bombastic: {
    voice: "en-US-GuyNeural",
    rate: "+10%",
    pitch: "+2Hz",
  },
};

interface CacheEntry {
  audio: Buffer;
  voice: string;
}

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<CacheEntry>>();
let cacheBytes = 0;

function sanitizeText(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TEXT_LENGTH);
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function cacheGet(key: string): CacheEntry | null {
  const existing = cache.get(key);
  if (!existing) return null;
  // Refresh LRU order
  cache.delete(key);
  cache.set(key, existing);
  return existing;
}

function cacheSet(key: string, entry: CacheEntry) {
  if (entry.audio.length > MAX_CACHE_BYTES / 2) return;
  const prev = cache.get(key);
  if (prev) {
    cacheBytes -= prev.audio.length;
    cache.delete(key);
  }
  while (
    cache.size >= MAX_CACHE_ENTRIES ||
    cacheBytes + entry.audio.length > MAX_CACHE_BYTES
  ) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = cache.get(oldestKey);
    if (oldest) cacheBytes -= oldest.audio.length;
    cache.delete(oldestKey);
  }
  cache.set(key, entry);
  cacheBytes += entry.audio.length;
}

async function synthesizeOnce(text: string, persona: HostPersona): Promise<CacheEntry> {
  const cfg = VOICE_CONFIG[persona];
  const tts = new MsEdgeTTS();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const task = (async () => {
    await tts.setMetadata(cfg.voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(escapeXml(text), {
      rate: cfg.rate,
      pitch: cfg.pitch,
    });
    const chunks: Buffer[] = [];
    for await (const chunk of audioStream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const audio = Buffer.concat(chunks);
    if (audio.length < 128) {
      throw new Error("TTS returned empty audio");
    }
    return { audio, voice: cfg.voice };
  })();

  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      try {
        tts.close();
      } catch {
        // Ignore close errors
      }
      reject(new Error("TTS synthesis timed out"));
    }, SYNTH_TIMEOUT_MS);
  });

  try {
    return await Promise.race([task, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
    try {
      tts.close();
    } catch {
      // Ignore close errors
    }
  }
}

export async function synthesizeHostSpeech(
  rawText: string,
  persona: HostPersona = "classic",
): Promise<{ audio: Buffer; voice: string; cached: boolean }> {
  const text = sanitizeText(rawText);
  if (!text) {
    throw new Error("EMPTY_TEXT");
  }

  const key = `${persona}:${text}`;
  const hit = cacheGet(key);
  if (hit) {
    return { audio: hit.audio, voice: hit.voice, cached: true };
  }

  const existing = inflight.get(key);
  if (existing) {
    const res = await existing;
    return { audio: res.audio, voice: res.voice, cached: false };
  }

  const job = (async () => {
    try {
      return await synthesizeOnce(text, persona);
    } catch {
      // One clean retry for transient Edge WebSocket hiccups
      return await synthesizeOnce(text, persona);
    }
  })();

  inflight.set(key, job);
  try {
    const result = await job;
    cacheSet(key, result);
    return { audio: result.audio, voice: result.voice, cached: false };
  } finally {
    inflight.delete(key);
  }
}
