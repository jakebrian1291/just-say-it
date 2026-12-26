import { useEffect, useRef } from "react";
import { chime } from "@/lib/game/sfx";

export function usePhaseChime(name: string | null) {
  const prev = useRef<string | null>(null);
  useEffect(() => {
    if (!name) return;
    if (prev.current && prev.current !== name) chime(name === "reveal" ? "win" : "go");
    prev.current = name;
  }, [name]);
}
