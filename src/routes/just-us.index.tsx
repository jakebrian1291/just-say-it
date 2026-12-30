import { createFileRoute } from "@tanstack/react-router";
import { JuHome } from "@/components/just-us/host";

export const Route = createFileRoute("/just-us/")({
  head: () => ({ meta: [{ title: "Just Us" }, { name: "theme-color", content: "#2a0f2e" }] }),
  component: JuHome,
});
