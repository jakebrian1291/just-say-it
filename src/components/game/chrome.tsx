import { useEffect, useState } from "react";
import { primeAudio } from "@/lib/game/sfx";
import type { Accent, PublicPhase } from "@/lib/game/types";

export const ACCENT: Record<Accent, string> = {
  yellow: "bg-yellow text-on-yellow",
  green: "bg-green text-on-green",
  purple: "bg-purple text-on-purple",
};

export function SoundUnlock() {
  useEffect(() => {
    const prime = () => primeAudio();
    window.addEventListener("pointerdown", prime, { once: true });
    return () => window.removeEventListener("pointerdown", prime);
  }, []);
  return null;
}

export function Wordmark({
  stacked = false,
  ink = false,
  tv = false,
}: {
  stacked?: boolean;
  ink?: boolean;
  tv?: boolean;
}) {
  if (stacked) {
    return (
      <h1 className="font-display text-6xl leading-[0.85] tracking-tight sm:text-8xl">
        <span className="block text-paper">JUST</span>
        <span className="block text-yellow">SAY IT</span>
      </h1>
    );
  }
  if (ink) {
    return (
      <p className={`font-display tracking-tight text-paper ${tv ? "text-4xl" : "text-xl"}`}>
        JUST <span className="text-yellow">SAY IT</span>
      </p>
    );
  }
  return <p className={`font-display tracking-tight ${tv ? "text-4xl" : "text-xl"}`}>JUST SAY IT</p>;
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
  return `${minutes}:${String(rest).padStart(2, "0")}`;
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
  return (
    <span
      className={`rounded-full bg-paper font-display tabular-nums text-ink ${
        tv ? "px-5 py-2 text-4xl" : "px-3 py-1 text-xl"
      }`}
    >
      {formatClock(ms)}
    </span>
  );
}
