import { createFileRoute } from "@tanstack/react-router";
import { JuPhone } from "@/components/just-us/phone";
import { cleanCode } from "@/lib/game/content";

export const Route = createFileRoute("/just-us/play/$code")({
  head: () => ({ meta: [{ title: "Just Us" }, { name: "theme-color", content: "#2a0f2e" }] }),
  component: Page,
});

function Page() {
  const { code } = Route.useParams();
  return <JuPhone code={cleanCode(code) ?? ""} />;
}
