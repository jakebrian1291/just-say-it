import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Heart, Mic, MicOff, Music, VolumeX } from "lucide-react";
import { QuipAvatar } from "@/lib/game/avatars";
import { previewPathPrefix } from "@/lib/preview-path-prefix";
import { juCreateRoom } from "@/lib/just-us/api";
import type { JuRoundResult, JuView } from "@/lib/just-us/engine";
import {
  juCancelVoice,
  juPrime,
  juRefreshMusic,
  juSpeak,
  juSfx,
  juStartMusic,
  juStopMusic,
  persistJuMusicOn,
  persistJuVoiceOn,
  readJuMusicOn,
  readJuVoiceOn,
} from "@/lib/just-us/audio";
import { juHostKey, useJuRoom } from "./use-ju-room";

export function JuWordmark({ small = false }: { small?: boolean }) {
  return (
    <span className={"ju-wordmark" + (small ? " is-small" : "")}>
      <span>Just</span> <em>Us</em>
      <Heart className="ju-wordmark-heart" fill="currentColor" aria-hidden />
    </span>
  );
}

export function JuBackdrop() {
  return (
    <div className="ju-backdrop" aria-hidden="true">
      <span className="ju-neon ju-neon-a">&#9829;</span>
      <span className="ju-neon ju-neon-b">&#9829;</span>
      <span className="ju-neon ju-neon-c">&#9825;</span>
      <span className="ju-glow ju-glow-a" />
      <span className="ju-glow ju-glow-b" />
    </div>
  );
}

export function JuHome() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");

  async function host() {
    juPrime();
    juSfx("click");
    setBusy(true);
    setError("");
    try {
      const res = await juCreateRoom();
      if (!res.ok) {
        setError(res.message);
        return;
      }
      localStorage.setItem(juHostKey(res.code), res.hostToken);
      await navigate({ to: "/just-us/tv/$code", params: { code: res.code } });
    } catch {
      setError("Couldn't open a room. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="ju ju-home">
      <JuBackdrop />
      <div className="ju-home-inner">
        <p className="ju-eyebrow">A couples game for two &middot; Supe Party Pack</p>
        <h1 className="ju-home-title">
          <JuWordmark />
        </h1>
        <p className="ju-home-sub">Two modes, one date night. See how in sync you really are.</p>
        <div className="ju-mode-cards">
          <div className="ju-mode-card">
            <span className="ju-mode-kicker">Mode 1 &middot; 10 rounds</span>
            <h2>Most Likely</h2>
            <p>&ldquo;Who&rsquo;s more likely to&hellip;&rdquo; You both point at a person. Agree, and you&rsquo;re in sync.</p>
          </div>
          <div className="ju-mode-card">
            <span className="ju-mode-kicker">Mode 2 &middot; 8 rounds</span>
            <h2>Read My Mind</h2>
            <p>Same prompt, both answer. Then guess what your partner wrote.</p>
          </div>
        </div>
        <div className="ju-home-actions">
          <button type="button" className="ju-btn ju-btn-gold ju-btn-big" onClick={() => void host()} disabled={busy}>
            {busy ? "Opening…" : "Host on the big screen"}
          </button>
          <form
            className="ju-join-form"
            onSubmit={(e) => {
              e.preventDefault();
              const c = code.toUpperCase().replace(/[^A-Z]/g, "");
              if (c.length === 4) void navigate({ to: "/just-us/play/$code", params: { code: c } });
              else setError("Enter the 4-letter code from the big screen.");
            }}
          >
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4))}
              placeholder="CODE"
              aria-label="4-letter room code"
              maxLength={4}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
            />
            <button type="submit" className="ju-btn ju-btn-rose">
              Join
            </button>
          </form>
        </div>
        {error ? <p className="ju-error">{error}</p> : null}
        <Link to="/games" className="ju-back-link">
          &larr; Supe Party Pack
        </Link>
      </div>
    </main>
  );
}

function Qr({ code }: { code: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  useEffect(() => {
    const prefix = previewPathPrefix(window.location.hostname, window.location.pathname) ?? "";
    const next = window.location.origin + prefix + "/just-us/play/" + code;
    setUrl(next);
    let alive = true;
    void import("qrcode")
      .then((m) => m.toDataURL(next, { margin: 1, width: 640, errorCorrectionLevel: "M" }))
      .then((d) => alive && setSrc(d))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [code]);
  return (
    <div className="ju-qr">
      {src ? <img src={src} alt={"QR code to join Just Us room " + code} /> : <span>QR loading…</span>}
      <span className="ju-qr-url">{url.replace(/^https?:\/\//, "").replace("/play/", "\u200b/play/")}</span>
    </div>
  );
}

function PlayerBadge({ p, size = 72, mood = "happy" }: { p: { name: string; avatar: number; id: string }; size?: number; mood?: "idle" | "happy" | "hyped" | "shocked" | "winner" }) {
  return (
    <span className="ju-badge">
      <QuipAvatar seed={p.id} index={p.avatar} size={size} mood={mood} />
      <span className="ju-badge-name">{p.name}</span>
    </span>
  );
}

function Hearts({ room }: { room: JuView }) {
  const total = room.mode === "read-my-mind" ? room.totalRounds * 2 : room.totalRounds;
  return (
    <span className="ju-hearts" aria-label={"Score " + room.score + " of " + total}>
      <Heart fill="currentColor" aria-hidden /> {room.score}
      <small>/{total || (room.mode === "read-my-mind" ? 16 : 10)}</small>
    </span>
  );
}

const ML_AGREE = ["In sync!", "Same wavelength!", "You two get each other.", "Certified mind readers.", "Couple goals."];
const ML_DIFF = ["Opposites attract?", "Somebody's in denial.", "We need to talk…", "Plot twist!", "Agree to disagree."];
const RMM_BOTH = ["Double mind meld!", "Telepathy confirmed.", "You finished each other's thoughts."];
const RMM_ONE = ["One of you is psychic.", "Halfway to telepathy.", "Close… one of you."];
const RMM_NONE = ["Total strangers?", "Brains on different planets.", "Maybe talk more?"];

function pick<T>(arr: T[], seed: number) {
  return arr[seed % arr.length]!;
}

function MlReveal({ room }: { room: JuView }) {
  const r = room.reveal;
  if (!r) return null;
  return (
    <div className={"ju-reveal " + (r.success ? "is-sync" : "is-miss")}>
      <div className="ju-reveal-pair">
        {room.players.map((p, i) => {
          const target = room.players.find((x) => x.id === r.picks?.[p.id]);
          return (
            <div key={p.id} className={"ju-reveal-card " + (i === 0 ? "from-left" : "from-right")}>
              <PlayerBadge p={p} size={84} mood={r.success ? "winner" : "shocked"} />
              <span className="ju-reveal-says">picked</span>
              <span className="ju-reveal-target">{target?.name ?? "?"}</span>
            </div>
          );
        })}
        <span className="ju-reveal-heart" aria-hidden="true">
          {r.success ? "\u2665" : "\u{1F494}"}
        </span>
      </div>
      <p className="ju-reveal-banner">{r.success ? pick(ML_AGREE, room.round) : pick(ML_DIFF, room.round)}</p>
      {r.success ? <p className="ju-reveal-points">+1 in sync</p> : null}
    </div>
  );
}

function RmmReveal({ room }: { room: JuView }) {
  const r: JuRoundResult | null = room.reveal;
  if (!r) return null;
  const hits = Object.values(r.hits ?? {}).filter(Boolean).length;
  const line = hits === 2 ? pick(RMM_BOTH, room.round) : hits === 1 ? pick(RMM_ONE, room.round) : pick(RMM_NONE, room.round);
  return (
    <div className={"ju-reveal " + (hits === 2 ? "is-sync" : hits === 0 ? "is-miss" : "is-half")}>
      <div className="ju-reveal-pair ju-rmm-pair">
        {room.players.map((p, i) => {
          const other = room.players.find((x) => x.id !== p.id);
          const hit = Boolean(r.hits?.[p.id]);
          return (
            <div key={p.id} className={"ju-reveal-card ju-rmm-card " + (i === 0 ? "from-left" : "from-right")}>
              <PlayerBadge p={p} size={64} mood={hit ? "winner" : "shocked"} />
              <span className="ju-rmm-label">wrote</span>
              <span className="ju-rmm-answer">{r.answers?.[p.id] || "—"}</span>
              <span className="ju-rmm-label">
                guessed {other?.name} wrote
              </span>
              <span className={"ju-rmm-guess " + (hit ? "is-hit" : "is-miss")}>
                {r.guesses?.[p.id] || "—"} {hit ? "\u2713" : "\u2717"}
              </span>
            </div>
          );
        })}
      </div>
      <p className="ju-reveal-banner">{line}</p>
      {hits ? <p className="ju-reveal-points">+{hits}</p> : null}
    </div>
  );
}

export function juEndTitle(pct: number) {
  if (pct >= 90) return "Soulmates. Officially.";
  if (pct >= 70) return "Seriously in sync!";
  if (pct >= 50) return "Pretty in tune.";
  if (pct >= 30) return "Opposites attract.";
  return "Mystery keeps it spicy.";
}

function EndScreen({ room }: { room: JuView }) {
  const mode = room.mode ?? room.lastMode;
  return (
    <div className="ju-end">
      <p className="ju-eyebrow">{mode === "read-my-mind" ? "Read My Mind" : "Most Likely"} &middot; final score</p>
      <div className="ju-end-pct">{room.percent}%</div>
      <p className="ju-end-label">{mode === "read-my-mind" ? "mind meld" : "in sync"}</p>
      <p className="ju-reveal-banner">{juEndTitle(room.percent)}</p>
      <div className="ju-end-pair">
        {room.players.map((p) => (
          <PlayerBadge key={p.id} p={p} size={80} mood="winner" />
        ))}
      </div>
      <div className="ju-recap">
        {room.history.map((h, i) => (
          <span key={i} className={"ju-recap-dot " + (h.success ? "is-sync" : mode === "read-my-mind" && Object.values(h.hits ?? {}).some(Boolean) ? "is-half" : "is-miss")} title={h.prompt}>
            {i + 1}
          </span>
        ))}
      </div>
      <p className="ju-hint">Play Again or Switch Mode on the VIP&rsquo;s device.</p>
    </div>
  );
}

export function JuHost({ code }: { code: string }) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    setToken(localStorage.getItem(juHostKey(code)) ?? "");
  }, [code]);
  const { result } = useJuRoom(code, token === null ? null : token ? "host" : "guest", token ?? "");
  const room = result && result.ok ? result.room : null;
  const isHost = Boolean(result && result.ok && result.role === "host");
  const [musicOn, setMusicOn] = useState(true);
  const [voiceOn, setVoiceOn] = useState(true);
  const [started, setStarted] = useState(false);
  const spoken = useRef("");
  const lastPhase = useRef("");
  const lastPlayers = useRef(0);

  useEffect(() => {
    setMusicOn(readJuMusicOn());
    setVoiceOn(readJuVoiceOn());
  }, []);

  // Start audio on first interaction (browsers block autoplay).
  useEffect(() => {
    if (started) return;
    const go = () => {
      juPrime();
      setStarted(true);
      if (readJuMusicOn()) juStartMusic();
    };
    window.addEventListener("pointerdown", go, { once: true });
    window.addEventListener("keydown", go, { once: true });
    return () => {
      window.removeEventListener("pointerdown", go);
      window.removeEventListener("keydown", go);
    };
  }, [started]);

  useEffect(() => () => {
    juStopMusic();
    juCancelVoice();
  }, []);

  const phase = room?.phase ?? "";
  const round = room?.round ?? 0;

  useEffect(() => {
    if (!room) return;
    if (room.players.length > lastPlayers.current) juSfx("join");
    lastPlayers.current = room.players.length;
    const key = phase + ":" + round;
    if (key === lastPhase.current) return;
    lastPhase.current = key;
    let line = "";
    const [a, b] = room.players;
    if (phase === "pick-mode") line = "Welcome, lovebirds! " + (a?.name ?? "The first player") + ", pick a mode on your device.";
    else if (phase === "ml-answer") line = "Who's more likely to " + room.prompt + "?";
    else if (phase === "rmm-write") line = room.prompt + ". Write your answer on your device.";
    else if (phase === "rmm-guess") line = "Now, what did your partner write?";
    else if (phase === "ml-reveal" && room.reveal) {
      juSfx("reveal");
      window.setTimeout(() => juSfx(room.reveal?.success ? "sync" : "miss"), 700);
      line = room.reveal.success ? pick(ML_AGREE, round) : pick(ML_DIFF, round);
    } else if (phase === "rmm-reveal" && room.reveal) {
      juSfx("reveal");
      const hits = Object.values(room.reveal.hits ?? {}).filter(Boolean).length;
      window.setTimeout(() => juSfx(hits ? "sync" : "miss"), 700);
      line = (a?.name ?? "") + " wrote: " + (room.reveal.answers?.[a?.id ?? ""] ?? "") + ". " + (b?.name ?? "") + " wrote: " + (room.reveal.answers?.[b?.id ?? ""] ?? "") + ".";
    } else if (phase === "end") {
      juSfx("finale");
      line = "That's the game! You were " + room.percent + " percent " + (room.mode === "read-my-mind" ? "mind melded" : "in sync") + ". " + juEndTitle(room.percent);
    }
    if (line && spoken.current !== key && started && voiceOn) {
      spoken.current = key;
      void juSpeak(line);
    }
  }, [phase, round, room, started, voiceOn]);

  if (result && !result.ok) {
    return (
      <main className="ju ju-center">
        <JuBackdrop />
        <p className="ju-big">{result.message}</p>
        <Link to="/just-us" className="ju-btn ju-btn-gold">
          Open a new room
        </Link>
      </main>
    );
  }

  const modeName = room?.mode === "read-my-mind" ? "Read My Mind" : "Most Likely";

  return (
    <main className="ju ju-host">
      <JuBackdrop />
      <header className="ju-top">
        <JuWordmark small />
        <div className="ju-top-mid">
          {room && room.mode && room.phase !== "end" ? (
            <span className="ju-pill">
              {modeName} &middot; Round {Math.min(room.round + 1, room.totalRounds)} of {room.totalRounds}
            </span>
          ) : null}
        </div>
        <div className="ju-top-right">
          {room && room.mode && room.phase !== "pick-mode" ? <Hearts room={room} /> : null}
          <button
            type="button"
            className="ju-icon-btn"
            aria-label={musicOn ? "Mute music" : "Unmute music"}
            onClick={() => {
              const next = !musicOn;
              setMusicOn(next);
              persistJuMusicOn(next);
              juPrime();
              if (next) juStartMusic();
              juRefreshMusic();
            }}
          >
            {musicOn ? <Music aria-hidden /> : <VolumeX aria-hidden />}
          </button>
          <button
            type="button"
            className="ju-icon-btn"
            aria-label={voiceOn ? "Mute host voice" : "Unmute host voice"}
            onClick={() => {
              const next = !voiceOn;
              setVoiceOn(next);
              persistJuVoiceOn(next);
              if (!next) juCancelVoice();
            }}
          >
            {voiceOn ? <Mic aria-hidden /> : <MicOff aria-hidden />}
          </button>
        </div>
      </header>

      {!room ? (
        <section className="ju-stage ju-center-col">
          <p className="ju-big">Opening the room…</p>
        </section>
      ) : room.phase === "lobby" || (room.phase === "pick-mode" && room.players.length < 2) ? (
        <section className="ju-stage ju-lobby">
          <div className="ju-lobby-left">
            <p className="ju-eyebrow">Scan to join, or go to</p>
            <p className="ju-join-url">{typeof window !== "undefined" ? window.location.host : ""}/just-us</p>
            <p className="ju-eyebrow">Room code</p>
            <p className="ju-code">{code}</p>
            <div className="ju-slots">
              {[0, 1].map((i) => {
                const p = room.players[i];
                return p ? (
                  <div key={p.id} className="ju-slot is-filled">
                    <PlayerBadge p={p} size={76} mood="hyped" />
                    {i === 0 ? <span className="ju-vip">VIP</span> : null}
                  </div>
                ) : (
                  <div key={i} className="ju-slot">
                    <Heart aria-hidden />
                    <span>Waiting…</span>
                  </div>
                );
              })}
            </div>
            <p className="ju-hint">Just Us is for exactly two players. {isHost ? "" : ""}</p>
          </div>
          <Qr code={code} />
        </section>
      ) : room.phase === "pick-mode" ? (
        <section className="ju-stage ju-center-col">
          <div className="ju-end-pair">
            {room.players.map((p) => (
              <PlayerBadge key={p.id} p={p} size={90} mood="hyped" />
            ))}
          </div>
          <h2 className="ju-big">Pick a mode</h2>
          <div className="ju-mode-cards">
            <div className="ju-mode-card">
              <span className="ju-mode-kicker">10 rounds</span>
              <h2>Most Likely</h2>
              <p>Who&rsquo;s more likely to&hellip;? Agree to score.</p>
            </div>
            <div className="ju-mode-card">
              <span className="ju-mode-kicker">8 rounds</span>
              <h2>Read My Mind</h2>
              <p>Answer the prompt, then guess your partner&rsquo;s answer.</p>
            </div>
          </div>
          <p className="ju-hint">{room.players[0]?.name} (VIP) is choosing on their device.</p>
        </section>
      ) : room.phase === "ml-answer" || room.phase === "ml-reveal" ? (
        <section className="ju-stage ju-center-col">
          <p className="ju-prompt-kicker">Who&rsquo;s more likely to&hellip;</p>
          <h2 className="ju-prompt">{room.prompt}?</h2>
          {room.phase === "ml-answer" ? (
            <div className="ju-status-row">
              {room.players.map((p) => (
                <span key={p.id} className={"ju-status " + (room.done[p.id] ? "is-done" : "")}>
                  <PlayerBadge p={p} size={56} mood={room.done[p.id] ? "happy" : "idle"} />
                  <span>{room.done[p.id] ? "Locked in" : "Thinking…"}</span>
                </span>
              ))}
            </div>
          ) : (
            <MlReveal room={room} />
          )}
          {room.phase === "ml-reveal" ? <p className="ju-hint">Next round on the VIP&rsquo;s device.</p> : null}
        </section>
      ) : room.phase === "rmm-write" || room.phase === "rmm-guess" || room.phase === "rmm-reveal" ? (
        <section className="ju-stage ju-center-col">
          <p className="ju-prompt-kicker">{room.phase === "rmm-guess" ? "Now read their mind" : "Read My Mind"}</p>
          <h2 className="ju-prompt">{room.prompt}</h2>
          {room.phase === "rmm-reveal" ? (
            <RmmReveal room={room} />
          ) : (
            <>
              <p className="ju-sub">
                {room.phase === "rmm-write" ? "Both of you: write your own answer." : "Both answers are in! Now guess what your partner wrote."}
              </p>
              <div className="ju-status-row">
                {room.players.map((p) => (
                  <span key={p.id} className={"ju-status " + (room.done[p.id] ? "is-done" : "")}>
                    <PlayerBadge p={p} size={56} mood={room.done[p.id] ? "happy" : "idle"} />
                    <span>{room.done[p.id] ? "Locked in" : "Writing…"}</span>
                  </span>
                ))}
              </div>
            </>
          )}
          {room.phase === "rmm-reveal" ? <p className="ju-hint">Next round on the VIP&rsquo;s device.</p> : null}
        </section>
      ) : (
        <section className="ju-stage ju-center-col">
          <EndScreen room={room} />
        </section>
      )}
    </main>
  );
}
