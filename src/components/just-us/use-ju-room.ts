import { useEffect, useRef, useState } from "react";
import { juAction, juSync, type JuClientResult } from "@/lib/just-us/api";

export function juHostKey(code: string) {
  return "just-us:host:" + code;
}
export function juPlayerKey(code: string) {
  return "just-us:player:" + code;
}

export function useJuRoom(code: string, as: "host" | "player" | "guest" | null, token: string) {
  const [result, setResult] = useState<JuClientResult | null>(null);
  const [netError, setNetError] = useState<string | null>(null);
  const gen = useRef(0);

  useEffect(() => {
    if (!as) return;
    let stop = false;
    let timer = 0;
    const poll = async () => {
      const id = gen.current;
      try {
        const res = await juSync({ data: { code, token, as } });
        if (!stop && id === gen.current) {
          setResult(res);
          setNetError(null);
        }
      } catch {
        if (!stop) setNetError("Connection lost. Retrying…");
      } finally {
        if (!stop) timer = window.setTimeout(() => void poll(), 800);
      }
    };
    void poll();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [as, code, token]);

  async function run(action: Record<string, unknown>) {
    const id = ++gen.current;
    try {
      const res = await juAction({ data: { code, token, ...action } as never });
      if (!stop_ok(id)) return res;
      if (res.ok || res.rejoin) setResult(res);
      return res;
    } catch {
      setNetError("Connection lost. Try again.");
      return { ok: false as const, message: "Connection lost. Try again." };
    }
  }
  function stop_ok(id: number) {
    return id === gen.current;
  }

  return { result, netError, run };
}
