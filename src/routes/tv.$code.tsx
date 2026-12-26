import { useEffect, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { TvScreen } from "@/components/game/tv-view";
import { cleanCode } from "@/lib/game/content";
import { hostKey } from "@/lib/game/session";

export const Route = createFileRoute("/tv/$code")({
  validateSearch: (search: Record<string, unknown>): { tv?: "1" } => ({
    tv: search.tv === "1" || search.tv === 1 || search.tv === true ? "1" : undefined,
  }),
  component: TvPage,
});

function TvPage() {
  const { code: raw } = Route.useParams();
  const code = cleanCode(raw);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!code) return;
    setToken(localStorage.getItem(hostKey(code)));
    setReady(true);
  }, [code]);

  if (!code) {
    return (
      <main className="grid min-h-dvh place-items-center bg-ink px-6 text-center text-paper">
        <div>
          <p className="font-display text-4xl">That code doesn't look right.</p>
          <Link to="/" className="mt-4 inline-block font-bold text-yellow">
            Back home
          </Link>
        </div>
      </main>
    );
  }
  if (!ready) {
    return (
      <main className="grid min-h-dvh place-items-center bg-ink text-paper">
        <p className="font-display text-3xl">Opening the room…</p>
      </main>
    );
  }
  return <TvScreen code={code} token={token} />;
}
