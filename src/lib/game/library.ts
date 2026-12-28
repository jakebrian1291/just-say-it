/**
 * Jake's game library. To add a game, append one entry here and give it a
 * banner style in library-view.tsx (or reuse an existing "art" key).
 * href is null while a game has no live link yet; the banner then shows
 * "Coming soon" and is not clickable.
 */
export type LibraryGame = {
  id: string;
  title: string;
  /** Optional explicit line breaks for the banner title. */
  titleLines?: string[];
  kicker: string;
  blurb: string;
  tags: string[];
  href: string | null;
  external?: boolean;
  art: "just-say-it" | "bible-jeopardy" | "generic";
};

export const LIBRARY_GAMES: LibraryGame[] = [
  {
    id: "just-say-it",
    title: "Just Say It!",
    titleLines: ["Just", "Say It!"],
    kicker: "Party game · 2–8 players",
    blurb: "Write the funniest answers on your phone, then vote head-to-head on the big screen.",
    tags: ["Phones + TV", "3 rounds"],
    href: "/",
    art: "just-say-it",
  },
  {
    id: "bible-jeopardy",
    title: "Bible Jeopardy",
    titleLines: ["Bible", "Jeopardy"],
    kicker: "Trivia · teams or solo",
    blurb: "Buzz in from your phone and race through Bible trivia categories on the big board.",
    tags: ["Phones + TV", "Buzzers"],
    href: null,
    art: "bible-jeopardy",
  },
];
