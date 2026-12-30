/**
 * Supe Party Pack. To add a game, append one entry here and give it a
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
  art: "just-say-it" | "bible-jeopardy" | "hot-seat" | "fishbowl" | "just-us" | "generic";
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
  {
    id: "hot-seat",
    title: "Hot Seat",
    titleLines: ["Hot", "Seat"],
    kicker: "Party game · bluff or tell the truth",
    blurb: "One player takes the Hot Seat, answers trivia, and tries to bluff past everyone else.",
    tags: ["Phones + TV", "Bluffing"],
    href: "https://hot-seat.apps.grok.bot/",
    external: true,
    art: "hot-seat",
  },
  {
    id: "fishbowl",
    title: "Fishbowl",
    titleLines: ["Fishbowl"],
    kicker: "Two teams · 4+ players",
    blurb: "Split into two teams and get the words across in three rounds: Taboo, Charades, and Password.",
    tags: ["Phones + TV", "Taboo · Charades · Password"],
    href: "https://fishbowl-2kii.onrender.com/host",
    external: true,
    art: "fishbowl",
  },
  {
    id: "just-us",
    title: "Just Us",
    titleLines: ["Just", "Us"],
    kicker: "Couples game · 2 players",
    blurb: "Date-night fun for two: play Most Likely or Read My Mind and see how in sync you really are.",
    tags: ["Phones + TV", "Most Likely · Read My Mind"],
    href: "/just-us",
    art: "just-us",
  },
];
