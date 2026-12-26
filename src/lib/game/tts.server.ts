import crypto from "node:crypto";
import tls from "node:tls";
import type { HostPersona } from "./host-voice";

const MAX_TEXT_LENGTH = 400;
const MAX_CACHE_ENTRIES = 60;
const MAX_CACHE_BYTES = 8 * 1024 * 1024; // 8 MB hard cap for Render 512 MB tier
const SYNTH_TIMEOUT_MS = 5500;

const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const SEC_MS_GEC_VERSION = "2-143.0.3650.96";
const EDGE_HOST = "speech.platform.bing.com";
const EDGE_PATH = "/consumer/speech/synthesize/readaloud/edge/v1";
const EDGE_ORIGIN = "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold";
const EDGE_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0";

const EDGE_COPYRIGHT = "Copyright (C) Microsoft Corporation. All rights reserved.";
const SWAP_FIRST_WORD = { swappedWord: 0xef0569fb, swappedSum: 0x76f50f34, swappedProduct: 0xc3efea97 };
const SWAP_SECOND_WORD = { swappedWord: 0xc31713db, swappedSum: 0x1881ce3c, swappedProduct: 0x35bd1ec9 };
const MIX_FIRST_WORD = [0xcf98b111, 0x87085b9f, 0x12ceb96d, 0x257e1d83];
const MIX_SECOND_WORD = [0xa27416f5, 0xd38396ff, 0x7c932b89, 0xbfa49f69];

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

function swapHalves(value: number): number {
  return ((value << 16) | (value >>> 16)) >>> 0;
}

function swapTerm(
  word: number,
  key: number,
  m: { swappedWord: number; swappedSum: number; swappedProduct: number },
): number {
  const sum = Math.imul(word, key) + Math.imul(swapHalves(word), m.swappedWord);
  const product = Math.imul(swapHalves(sum), m.swappedSum) >>> 0;
  return (Math.imul(swapHalves(product), m.swappedProduct) + product) >>> 0;
}

function swapAndMultiply(value: number, multipliers: readonly number[]): number {
  for (const mult of multipliers) {
    value = Math.imul(swapHalves(value), mult) >>> 0;
  }
  return value;
}

function cs64(message: Uint8Array, digest: Uint8Array): Uint8Array {
  const digestView = new DataView(digest.buffer, digest.byteOffset, digest.byteLength);
  const firstKey = (digestView.getUint32(0, true) | 1) >>> 0;
  const secondKey = (digestView.getUint32(4, true) | 1) >>> 0;
  const padded = new Uint8Array(Math.ceil(message.length / 8) * 8);
  padded.set(message);
  const words = new DataView(padded.buffer);
  let swapSum = 0;
  let lastSwap = 0;
  let mix = 0;
  let mixSum = 0;
  for (let offset = 0; offset < padded.length; offset += 8) {
    const firstWord = words.getUint32(offset, true);
    const secondWord = words.getUint32(offset + 4, true);
    const firstSwap = swapTerm(firstWord, firstKey, SWAP_FIRST_WORD);
    lastSwap = swapTerm(secondWord, secondKey, SWAP_SECOND_WORD);
    swapSum = (swapSum + firstSwap + lastSwap) >>> 0;
    mix = swapAndMultiply(Math.imul(mix + firstWord, firstKey), MIX_FIRST_WORD);
    mixSum = (mixSum + mix) >>> 0;
    mix = swapAndMultiply(Math.imul(mix + secondWord, secondKey), MIX_SECOND_WORD);
    mixSum = (mixSum + mix) >>> 0;
  }
  const checksum = new Uint8Array(8);
  const view = new DataView(checksum.buffer);
  view.setUint32(0, lastSwap ^ mix, true);
  view.setUint32(4, swapSum ^ mixSum, true);
  return checksum;
}

function generateSecMsGecV2(): string {
  const WIN_EPOCH = 11644473600;
  let ticks = Math.floor(Date.now() / 1000) + WIN_EPOCH;
  ticks -= ticks % 300;
  ticks *= 1e7;
  const input = EDGE_COPYRIGHT + ticks.toFixed(0) + TRUSTED_CLIENT_TOKEN;
  const message = new TextEncoder().encode(input);
  const digest = crypto.createHash("sha256").update(message).digest();
  const check = Buffer.from(cs64(message, digest)).toString("hex").toUpperCase();
  return `${check}-${digest.toString("hex").toUpperCase()}`;
}

function encodeWsTextFrame(payload: string): Buffer {
  const data = Buffer.from(payload, "utf8");
  const len = data.length;
  const mask = crypto.randomBytes(4);
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(6);
    header[0] = 0x81; // FIN + text frame
    header[1] = 0x80 | len;
    mask.copy(header, 2);
  } else if (len < 65536) {
    header = Buffer.alloc(8);
    header[0] = 0x81;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
    mask.copy(header, 4);
  } else {
    header = Buffer.alloc(14);
    header[0] = 0x81;
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
    mask.copy(header, 10);
  }
  const masked = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i += 1) {
    masked[i] = data[i]! ^ mask[i & 3]!;
  }
  return Buffer.concat([header, masked]);
}

function sanitizeText(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TEXT_LENGTH);
}

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function cacheGet(key: string): CacheEntry | null {
  const existing = cache.get(key);
  if (!existing) return null;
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
  while (cache.size >= MAX_CACHE_ENTRIES || cacheBytes + entry.audio.length > MAX_CACHE_BYTES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = cache.get(oldestKey);
    if (oldest) cacheBytes -= oldest.audio.length;
    cache.delete(oldestKey);
  }
  cache.set(key, entry);
  cacheBytes += entry.audio.length;
}

function synthesizeOnce(text: string, persona: HostPersona): Promise<CacheEntry> {
  const cfg = VOICE_CONFIG[persona];
  const connId = crypto.randomUUID().replace(/-/g, "");
  const reqId = crypto.randomUUID().replace(/-/g, "");
  const secMsGec = generateSecMsGecV2();
  const wsPath = `${EDGE_PATH}?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&Sec-MS-GEC=${secMsGec}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}&ConnectionId=${connId}`;
  const wsKey = crypto.randomBytes(16).toString("base64");

  return new Promise<CacheEntry>((resolve, reject) => {
    let settled = false;
    let upgraded = false;
    let rx: Buffer = Buffer.alloc(0);
    const audioChunks: Buffer[] = [];

    const socket = tls.connect({
      host: EDGE_HOST,
      port: 443,
      servername: EDGE_HOST,
    });

    const timer = setTimeout(() => {
      finish(new Error("TTS synthesis timed out"));
    }, SYNTH_TIMEOUT_MS);

    function finish(err: Error | null, entry?: CacheEntry) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.destroy();
      } catch {
        // Ignore
      }
      if (err) reject(err);
      else if (entry) resolve(entry);
    }

    socket.on("secureConnect", () => {
      const handshake =
        `GET ${wsPath} HTTP/1.1\r\n` +
        `Host: ${EDGE_HOST}\r\n` +
        `Upgrade: websocket\r\n` +
        `Connection: Upgrade\r\n` +
        `Sec-WebSocket-Key: ${wsKey}\r\n` +
        `Sec-WebSocket-Version: 13\r\n` +
        `Origin: ${EDGE_ORIGIN}\r\n` +
        `User-Agent: ${EDGE_UA}\r\n\r\n`;
      socket.write(handshake);
    });

    function sendSynthesisRequest() {
      const ts = new Date().toString();
      const configMsg =
        `X-Timestamp:${ts}\r\n` +
        `Content-Type:application/json; charset=utf-8\r\n` +
        `Path:speech.config\r\n\r\n` +
        `{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n`;
      const ssmlMsg =
        `X-RequestId:${reqId}\r\n` +
        `Content-Type:application/ssml+xml\r\n` +
        `X-Timestamp:${ts}\r\n` +
        `Path:ssml\r\n\r\n` +
        `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US">` +
        `<voice name="${cfg.voice}">` +
        `<prosody pitch="${cfg.pitch}" rate="${cfg.rate}" volume="+0%">${escapeXml(text)}</prosody>` +
        `</voice></speak>`;
      socket.write(encodeWsTextFrame(configMsg));
      socket.write(encodeWsTextFrame(ssmlMsg));
    }

    function drainFrames() {
      while (rx.length >= 2) {
        const opcode = rx[0]! & 0x0f;
        const masked = (rx[1]! & 0x80) !== 0;
        let payloadLen = rx[1]! & 0x7f;
        let offset = 2;
        if (payloadLen === 126) {
          if (rx.length < 4) return;
          payloadLen = rx.readUInt16BE(2);
          offset = 4;
        } else if (payloadLen === 127) {
          if (rx.length < 10) return;
          payloadLen = Number(rx.readBigUInt64BE(2));
          offset = 10;
        }
        const maskLen = masked ? 4 : 0;
        if (rx.length < offset + maskLen + payloadLen) return;
        const payload = rx.subarray(offset + maskLen, offset + maskLen + payloadLen);
        rx = rx.subarray(offset + maskLen + payloadLen);

        if (opcode === 0x08) {
          // Close frame
          const audio = Buffer.concat(audioChunks);
          if (audio.length > 128) finish(null, { audio, voice: cfg.voice });
          else finish(new Error("Edge TTS closed before audio completed"));
          return;
        }
        if (opcode === 0x02 && payload.length >= 2) {
          // Binary audio frame: 2-byte BE header length + header + MP3 bytes
          const headerLen = payload.readUInt16BE(0);
          const header = payload.subarray(2, 2 + headerLen).toString("utf8");
          if (header.includes("Path:audio")) {
            audioChunks.push(Buffer.from(payload.subarray(2 + headerLen)));
          }
        } else if (opcode === 0x01) {
          const msg = payload.toString("utf8");
          if (msg.includes("Path:turn.end")) {
            const audio = Buffer.concat(audioChunks);
            if (audio.length > 128) finish(null, { audio, voice: cfg.voice });
            else finish(new Error("Edge TTS returned empty audio"));
            return;
          }
        }
      }
    }

    socket.on("data", (chunk: Buffer) => {
      rx = rx.length === 0 ? chunk : Buffer.concat([rx, chunk]);
      if (!upgraded) {
        const headerEnd = rx.indexOf("\r\n\r\n");
        if (headerEnd === -1) return;
        const headerStr = rx.subarray(0, headerEnd).toString("utf8");
        if (!headerStr.startsWith("HTTP/1.1 101")) {
          const statusLine = headerStr.split("\r\n", 1)[0] ?? "HTTP error";
          finish(new Error(`Edge TTS upgrade failed: ${statusLine}`));
          return;
        }
        upgraded = true;
        rx = rx.subarray(headerEnd + 4);
        sendSynthesisRequest();
      }
      drainFrames();
    });

    socket.on("error", (err) => finish(err));
    socket.on("close", () => {
      if (!settled) {
        const audio = Buffer.concat(audioChunks);
        if (audio.length > 128) finish(null, { audio, voice: cfg.voice });
        else finish(new Error("Edge TTS socket closed early"));
      }
    });
  });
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
