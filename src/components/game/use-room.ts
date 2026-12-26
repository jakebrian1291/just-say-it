import { useEffect, useRef, useState } from "react";
import { roomAction, syncRoom } from "@/lib/game/api";
import type { ClientResult, RoomAction } from "@/lib/game/types";

type Role = "host" | "player" | "audience";

export function useRoom(code: string, as: Role | null, token: string) {
  const [result, setResult] = useState<ClientResult | null>(null);
  const [receivedAt, setReceivedAt] = useState(() => Date.now());
  const [netError, setNetError] = useState<string | null>(null);
  const gen = useRef(0);

  function take(id: number, res: ClientResult) {
    if (id !== gen.current) return;
    setResult(res);
    setReceivedAt(Date.now());
    setNetError(null);
  }

  useEffect(() => {
    if (!as) return;
    let stop = false;
    let timer = 0;
    const poll = async () => {
      const id = gen.current;
      try {
        const res = await syncRoom({ data: { code, token, as } });
        if (!stop && id === gen.current) {
          setResult(res);
          setReceivedAt(Date.now());
          setNetError(null);
        }
      } catch (error) {
        if (!stop) setNetError(error instanceof Error ? error.message : "Connection lost");
      } finally {
        if (!stop) timer = window.setTimeout(() => void poll(), 900);
      }
    };
    void poll();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [as, code, token]);

  async function run(action: RoomAction) {
    const id = ++gen.current;
    try {
      const res = await roomAction({ data: action });
      if (res.ok || res.rejoin) take(id, res);
      return res;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Connection lost";
      setNetError(message);
      return { ok: false as const, message };
    }
  }

  function adopt(res: ClientResult) {
    take(++gen.current, res);
  }

  return { result, receivedAt, netError, run, adopt };
}
