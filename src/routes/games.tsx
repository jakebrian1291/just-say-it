import { createFileRoute } from "@tanstack/react-router";
import { LibraryView } from "@/components/game/library-view";

export const Route = createFileRoute("/games")({
  head: () => ({
    meta: [
      { title: "Supe Party Pack" },
      { name: "description", content: "Supe Party Pack: pick a game and start playing." },
      { name: "theme-color", content: "#0b0b0c" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,700;0,800;1,700&display=swap",
      },
    ],
  }),
  component: LibraryView,
});
