import { useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Tv, Smartphone, Sparkles } from "lucide-react";
import { LIVE_ROUNDS, cleanCode } from "@/lib/game/content";
import { createRoom } from "@/lib/game/api";
import { QuipAvatar } from "@/lib/game/avatars";
import { playUiClick, primeAudio } from "@/lib/game/sfx";
import { hostKey, tvModeKey } from "@/lib/game/session";
import { ACCENT_BADGE, Wordmark } from "./chrome";
import { StudioStage } from "./studio-stage";
import { enterFullscreen } from "./use-tv-mode";

export function HomeView() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [hint, setHint] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function onCode(value: string) {
    const next = value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
    const stripped = value.toUpperCase().replace(/\s+/g, "");
    if (/[IO]/.test(stripped)) setHint("No I or O — they look like numbers.");
    else setHint("");
    setCode(next);
    setError("");
  }

  async function host(tvMode: boolean) {
    primeAudio();
    playUiClick();
    setBusy(true);
    setError("");
    if (tvMode) void enterFullscreen();
    try {
      const res = await createRoom();
      if (!res.ok) {
        setError(res.message);
        return;
      }
      localStorage.setItem(hostKey(res.code), res.hostToken);
      if (tvMode) localStorage.setItem(tvModeKey(), "1");
      else localStorage.removeItem(tvModeKey());
      await navigate({
        to: "/tv/$code",
        params: { code: res.code },
        search: tvMode ? { tv: "1" } : {},
      });
    } catch {
      setError("Couldn't open a room. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function join(event: FormEvent) {
    event.preventDefault();
    primeAudio();
    playUiClick();
    const next = cleanCode(code);
    if (!next) {
      setError("Enter the 4-letter code from the big screen.");
      return;
    }
    void navigate({ to: "/play/$code", params: { code: next } });
  }

  return (
    <main className="qp-home qp-studio qp-studio-blue has-studio-3d min-h-dvh px-4 py-6 sm:px-8 sm:py-10">
      <StudioStage theme="blue" variant="home" phase="lobby" />
      <div className="mx-auto flex w-full max-w-5xl flex-col">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-yellow px-3.5 py-1 text-xs font-bold tracking-widest text-ink qp-pill">
              <Sparkles className="size-3.5" aria-hidden />
              PARTY GAME NIGHT · 2–8 PLAYERS
            </span>
            <div className="mt-3">
              <Wordmark stacked />
            </div>
          </div>

          <div className="flex items-end gap-2 sm:gap-3" aria-hidden="true">
            <QuipAvatar seed="mascot-a" index={0} size={68} mood="hyped" className="qp-avatar-bob" />
            <QuipAvatar
              seed="mascot-b"
              index={1}
              size={76}
              mood="happy"
              className="qp-avatar-bob"
              style={{ animationDelay: "0.35s" }}
            />
            <QuipAvatar
              seed="mascot-c"
              index={2}
              size={64}
              mood="winner"
              className="qp-avatar-bob"
              style={{ animationDelay: "0.7s" }}
            />
          </div>
        </div>

        <p className="mt-4 max-w-2xl text-lg font-semibold text-paper/95 sm:text-xl">
          One screen runs the show. Every phone writes four hilarious answers, then the room votes head-to-head.
          Sweep every vote for a <span className="text-yellow">JUST SAY IT!</span> 2x bonus.
        </p>

        <div className="mt-7 grid gap-5 md:grid-cols-2">
          <section className="qp-card qp-card-tilt-l flex flex-col rounded-3xl p-6">
            <div className="flex items-center gap-2 text-xs font-bold tracking-widest text-electric">
              <Tv className="size-4" aria-hidden />
              THE BIG SCREEN
            </div>
            <h2 className="mt-1 font-display text-4xl leading-none text-ink">Host a room</h2>
            <p className="mt-2.5 text-base font-medium text-ink/75">
              Put this on the TV or laptop. A room code and QR pop up so everyone can scan right in.
            </p>
            <button
              type="button"
              onClick={() => void host(true)}
              disabled={busy}
              className="qp-btn mt-5 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-yellow font-display text-2xl text-ink disabled:opacity-50"
            >
              <Tv className="size-6" aria-hidden />
              {busy ? "Opening…" : "Host in TV Mode"}
            </button>
            <button
              type="button"
              onClick={() => void host(false)}
              disabled={busy}
              className="qp-btn mt-3 h-12 w-full rounded-2xl bg-paper font-display text-lg text-ink disabled:opacity-50"
            >
              Host in regular window
            </button>
          </section>

          <section className="qp-card qp-card-tilt-r flex flex-col rounded-3xl p-6">
            <div className="flex items-center gap-2 text-xs font-bold tracking-widest text-purple">
              <Smartphone className="size-4" aria-hidden />
              YOUR PHONE CONTROLLER
            </div>
            <h2 className="mt-1 font-display text-4xl leading-none text-ink">Join a room</h2>
            <p className="mt-2.5 text-base font-medium text-ink/75">
              Punch in the 4-letter code on the TV, or just scan the QR code with your camera.
            </p>
            <form onSubmit={join} className="mt-5 flex flex-1 flex-col">
              <label className="sr-only" htmlFor="room-code">
                4-letter room code
              </label>
              <input
                id="room-code"
                value={code}
                onChange={(event) => onCode(event.target.value)}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                maxLength={4}
                placeholder="ABCD"
                className="h-14 w-full rounded-2xl border-3 border-ink bg-ink/5 px-4 text-center font-display text-3xl tracking-[0.28em] text-ink outline-none focus:bg-yellow/15"
              />
              {hint ? <p className="mt-2 text-sm font-bold text-ink/65">{hint}</p> : null}
              {error ? <p className="mt-2 text-sm font-bold text-coral">{error}</p> : null}
              <button
                type="submit"
                className="qp-btn mt-auto pt-0 h-14 w-full rounded-2xl bg-green font-display text-2xl text-ink mt-4"
              >
                Join game!
              </button>
            </form>
          </section>
        </div>

        <section className="mt-8 grid gap-3 sm:grid-cols-3">
          {LIVE_ROUNDS.map((round) => (
            <article
              key={round.title}
              className={`rounded-2xl p-4 qp-pill ${ACCENT_BADGE[round.accent]}`}
            >
              <p className="text-xs font-bold tracking-widest opacity-80">{round.kicker}</p>
              <p className="mt-0.5 font-display text-2xl leading-none">{round.title}</p>
              <p className="mt-1.5 text-sm font-semibold opacity-90">{round.detail}</p>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
