import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { LIVE_ROUNDS, cleanCode } from "@/lib/game/content";
import { createRoom } from "@/lib/game/api";
import { hostKey, tvModeKey } from "@/lib/game/session";
import { previewPathPrefix } from "@/lib/preview-path-prefix";
import { ACCENT, Wordmark } from "./chrome";
import { enterFullscreen } from "./use-tv-mode";

export function HomeView() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [hint, setHint] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [fileHref, setFileHref] = useState("/Just-Say-It.zip");

  useEffect(() => {
    const prefix = previewPathPrefix(window.location.hostname, window.location.pathname) ?? "";
    setFileHref(`${prefix}/Just-Say-It.zip`);
  }, []);

  function onCode(value: string) {
    const next = value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
    const stripped = value.toUpperCase().replace(/\s+/g, "");
    if (/[IO]/.test(stripped)) setHint("No I or O — they look like numbers.");
    else setHint("");
    setCode(next);
    setError("");
  }

  async function host(tvMode: boolean) {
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
    const next = cleanCode(code);
    if (!next) {
      setError("Enter the 4-letter code from the big screen.");
      return;
    }
    void navigate({ to: "/play/$code", params: { code: next } });
  }

  const rounds = LIVE_ROUNDS.map((round) => ({
    accent: round.accent,
    title: round.title,
    line: round.detail,
  }));

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-4 py-6 sm:px-8 sm:py-12">
      <p className="text-sm font-bold tracking-widest text-yellow">PHONES VS THE ROOM</p>
      <div className="mt-3">
        <Wordmark stacked />
      </div>
      <p className="mt-4 max-w-xl text-lg text-paper/80">
        One screen runs the show. Every other phone writes four answers, then the room votes.
      </p>
      <a
        href={fileHref}
        download="Just-Say-It.zip"
        className="mt-5 inline-flex h-14 items-center rounded-2xl bg-yellow px-5 font-display text-xl text-on-yellow press"
      >
        Download the game file
      </a>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <section className="rounded-3xl bg-paper p-5 text-ink press-yellow">
          <p className="text-sm font-bold tracking-wide text-ink/60">THE BIG SCREEN</p>
          <h2 className="mt-1 font-display text-4xl leading-none">Host a room</h2>
          <p className="mt-3 text-base text-ink/70">
            Put this on the TV. A code and a QR show up. Phones join from there.
          </p>
          <button
            type="button"
            onClick={() => void host(false)}
            disabled={busy}
            className="mt-5 h-14 w-full rounded-2xl bg-yellow font-display text-xl text-on-yellow press disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {busy ? "Opening…" : "Host a room"}
          </button>
          <button
            type="button"
            onClick={() => void host(true)}
            disabled={busy}
            className="mt-3 h-12 w-full rounded-2xl bg-ink font-display text-lg text-paper press-yellow disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Host in TV Mode
          </button>
        </section>

        <form onSubmit={join} className="rounded-3xl bg-paper p-5 text-ink press-yellow">
          <p className="text-sm font-bold tracking-wide text-ink/60">I'M ON MY PHONE</p>
          <h2 className="mt-1 font-display text-4xl leading-none">Join with a code</h2>
          <label className="mt-4 block">
            <span className="text-sm font-bold text-ink/60">Room code</span>
            <input
              value={code}
              onChange={(event) => onCode(event.target.value)}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              inputMode="text"
              maxLength={4}
              placeholder="ABCD"
              className="mt-2 h-16 w-full rounded-2xl bg-ink/5 px-4 text-center font-display text-4xl tracking-widest text-ink outline-none placeholder:text-ink/20 focus:ring-2 focus:ring-ink"
            />
          </label>
          {hint ? <p className="mt-2 text-sm font-bold text-ink/60">{hint}</p> : null}
          <button
            type="submit"
            className="mt-4 h-14 w-full rounded-2xl bg-ink font-display text-xl text-paper press-yellow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow"
          >
            Join
          </button>
        </form>
      </div>

      {error ? <p className="mt-4 font-bold text-yellow">{error}</p> : null}

      <ol className="mt-8 grid gap-3 sm:grid-cols-3">
        {rounds.map((round) => (
          <li key={round.title} className={`rounded-3xl p-4 ${ACCENT[round.accent]}`}>
            <p className="font-display text-2xl leading-none">{round.title}</p>
            <p className="mt-2 text-sm font-bold">{round.line}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}
