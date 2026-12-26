import { useEffect, useState } from "react";
import { primeAudio } from "@/lib/game/sfx";
import type { Accent, PublicPhase } from "@/lib/game/types";

export const ACCENT: Record<Accent, string> = {
  yellow: "qp-studio qp-studio-yellow",
  green: "qp-studio qp-studio-green",
  purple: "qp-studio qp-studio-purple",
};

export const ACCENT_BADGE: Record<Accent, string> = {
  yellow: "bg-yellow text-ink",
  green: "bg-green text-ink",
  purple: "bg-purple text-paper",
};

export function SoundUnlock() {
  useEffect(() => {
    const prime = () => primeAudio();
    window.addEventListener("pointerdown", prime, { once: true });
    window.addEventListener("keydown", prime, { once: true });
    return () => {
      window.removeEventListener("pointerdown", prime);
      window.removeEventListener("keydown", prime);
    };
  }, []);
  return null;
}

export function Wordmark({
  stacked = false,
  tv = false,
}: {
  stacked?: boolean;
  ink?: boolean;
  tv?: boolean;
}) {
  if (stacked) {
    return (
      <div className="inline-block -rotate-2 select-none">
        <h1 className="qp-title text-6xl leading-[0.86] sm:text-8xl">
          <span className="block text-paper">JUST</span>
          <span className="block text-yellow">SAY IT!</span>
        </h1>
      </div>
    );
  }
  return (
    <div className="inline-flex -rotate-2 items-center gap-1.5 select-none">
      <p className={"qp-title-sm leading-none text-paper " + (tv ? "text-4xl" : "text-2xl")}>
        JUST <span className="text-yellow">SAY IT!</span>
      </p>
    </div>
  );
}

export function endsAtOf(phase: PublicPhase): number | null {
  if ("endsAt" in phase) return phase.endsAt;
  return null;
}

export function formatClock(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes <= 0) return String(seconds);
  return minutes + ":" + String(rest).padStart(2, "0");
}

export function useServerNow(serverNow: number, receivedAt: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, []);
  return now + (serverNow - receivedAt);
}

export function TimerChip({ ms, tv = false }: { ms: number | null; tv?: boolean }) {
  if (ms == null) return null;
  const urgent = ms <= 15_000 && ms > 0;
  return (
    <span
      className={
        "inline-flex items-center justify-center rounded-2xl font-display tabular-nums qp-pill " +
        (urgent ? "qp-hurry-pulse " : "bg-paper text-ink ") +
        (tv ? "min-w-[5.2rem] px-5 py-1.5 text-4xl" : "min-w-[3.4rem] px-3.5 py-1 text-xl")
      }
    >
      {formatClock(ms)}
    </span>
  );
}
