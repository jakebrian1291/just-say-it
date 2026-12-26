import { Link, createFileRoute } from "@tanstack/react-router";
import { PhoneScreen } from "@/components/game/phone-view";
import { cleanCode } from "@/lib/game/content";

export const Route = createFileRoute("/play/$code")({
  component: PlayPage,
});

function PlayPage() {
  const { code: raw } = Route.useParams();
  const code = cleanCode(raw);
  if (!code) {
    return (
      <main className="grid min-h-dvh place-items-center bg-paper px-6 text-center text-ink">
        <div>
          <p className="font-display text-4xl">That code doesn't look right.</p>
          <Link to="/" className="mt-4 inline-block font-bold">
            Back home
          </Link>
        </div>
      </main>
    );
  }
  return <PhoneScreen code={code} />;
}
