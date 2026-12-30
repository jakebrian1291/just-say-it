import { createFileRoute } from "@tanstack/react-router";
import { JuHost } from "@/components/just-us/host";
import { cleanCode } from "@/lib/game/content";

export const Route = createFileRoute("/just-us/tv/$code")({
  head: () => ({ meta: [{ title: "Just Us" }, { name: "theme-color", content: "#2a0f2e" }] }),
  component: Page,
});

function Page() {
  const { code } = Route.useParams();
  return <JuHost code={cleanCode(code) ?? ""} />;
}
