import type { HostPersona } from "../../../src/lib/game/host-voice";
import { synthesizeHostSpeech } from "../../../src/lib/game/tts.server";

interface NitroEvent {
  url: URL;
  req: Request;
}

function parsePersona(value: string | null | undefined): HostPersona {
  return value === "bombastic" ? "bombastic" : "classic";
}

export default async function ttsHandler(event: NitroEvent): Promise<Response> {
  const method = (event.req.method ?? "GET").toUpperCase();
  let text = "";
  let persona: HostPersona = "classic";

  if (method === "GET") {
    text = event.url.searchParams.get("text") ?? "";
    persona = parsePersona(event.url.searchParams.get("persona"));
  } else if (method === "POST") {
    try {
      const body = (await event.req.json()) as { text?: unknown; persona?: unknown };
      text = typeof body.text === "string" ? body.text : "";
      persona = parsePersona(typeof body.persona === "string" ? body.persona : null);
    } catch {
      return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
        status: 400,
        headers: { "content-type": "application/json; charset=utf-8" },
      });
    }
  } else {
    return new Response("Method Not Allowed", { status: 405 });
  }

  if (!text.trim()) {
    return new Response(JSON.stringify({ error: "Missing text" }), {
      status: 400,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  }

  try {
    const { audio, voice, cached } = await synthesizeHostSpeech(text, persona);
    return new Response(new Uint8Array(audio), {
      status: 200,
      headers: {
        "content-type": "audio/mpeg",
        "content-length": String(audio.length),
        "cache-control": "public, max-age=3600",
        "x-tts-voice": voice,
        "x-tts-cache": cached ? "HIT" : "MISS",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "TTS unavailable";
    if (msg === "EMPTY_TEXT") {
      return new Response(JSON.stringify({ error: "Missing text" }), {
        status: 400,
        headers: { "content-type": "application/json; charset=utf-8" },
      });
    }
    return new Response(JSON.stringify({ error: "TTS unavailable" }), {
      status: 502,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }
}
