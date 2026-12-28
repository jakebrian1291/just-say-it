import { createFileRoute } from "@tanstack/react-router";
import { LibraryView } from "@/components/game/library-view";

export const Route = createFileRoute("/games")({
  head: () => ({
    meta: [
      { title: "Game Library" },
      { name: "description", content: "Jake's game library: pick a game and start playing." },
    ],
  }),
  component: LibraryView,
});
