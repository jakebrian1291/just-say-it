import { useCallback, useEffect, useState } from "react";
import { tvModeKey } from "@/lib/game/session";

function readStoredTvMode() {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get("tv") === "1") return true;
  return window.localStorage.getItem(tvModeKey()) === "1";
}

function persistTvMode(on: boolean) {
  if (on) window.localStorage.setItem(tvModeKey(), "1");
  else window.localStorage.removeItem(tvModeKey());
  const url = new URL(window.location.href);
  if (on) url.searchParams.set("tv", "1");
  else url.searchParams.delete("tv");
  window.history.replaceState(window.history.state, "", url);
}

export async function enterFullscreen() {
  const root = document.documentElement;
  if (document.fullscreenElement || typeof root.requestFullscreen !== "function") return;
  try {
    await Promise.race([
      root.requestFullscreen(),
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, 500);
      }),
    ]);
  } catch {
    // Fullscreen can be blocked by the browser or the casting surface.
  }
}

async function leaveFullscreen() {
  if (!document.fullscreenElement || typeof document.exitFullscreen !== "function") return;
  try {
    await document.exitFullscreen();
  } catch {
    // Ignore a rejected exit; visual TV Mode can still turn off.
  }
}

export function useTvMode() {
  const [tvMode, setTvMode] = useState(readStoredTvMode);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const on = readStoredTvMode();
    setTvMode(on);
    if (on) persistTvMode(true);
    setFullscreen(Boolean(document.fullscreenElement));
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("tv-mode", tvMode);
    return () => document.documentElement.classList.remove("tv-mode");
  }, [tvMode]);

  const enable = useCallback(async () => {
    persistTvMode(true);
    setTvMode(true);
    await enterFullscreen();
  }, []);

  const disable = useCallback(async () => {
    persistTvMode(false);
    setTvMode(false);
    await leaveFullscreen();
  }, []);

  const toggle = useCallback(async () => {
    if (tvMode) await disable();
    else await enable();
  }, [disable, enable, tvMode]);

  return { tvMode, fullscreen, enable, disable, toggle };
}
