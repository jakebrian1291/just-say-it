import type { Accent } from "./types.ts";

export const APP_NAME = "Just Say It";
export const PROMPTS_PER_PLAYER = 4;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
// Quiplash 2 (Jackbox Party Pack 3) caps answers at 45 characters:
// its controller input is <input id="quiplash-answer-input" ... maxlength="45">.
export const ANSWER_MAX = 45;

const graphemeSegmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

/** Split into user-perceived characters so emoji (incl. ZWJ sequences and flags) count as one. */
export function answerGraphemes(text: string): string[] {
  if (graphemeSegmenter) return Array.from(graphemeSegmenter.segment(text), (part) => part.segment);
  return Array.from(text);
}

export function answerLength(text: string): number {
  return answerGraphemes(text).length;
}

/** Cut to at most max user-perceived characters without splitting an emoji or surrogate pair. */
export function truncateAnswer(text: string, max: number = ANSWER_MAX): string {
  const parts = answerGraphemes(text);
  return parts.length <= max ? text : parts.slice(0, max).join("");
}

/**
 * What the typing box keeps: turns line breaks/tabs into spaces, strips control
 * characters and lone surrogates (half an emoji), and stops at ANSWER_MAX
 * characters. Does not trim, so players can still type spaces.
 */
export function limitAnswerInput(raw: string): string {
  return truncateAnswer(normalizeAnswerInput(raw));
}

function normalizeAnswerInput(raw: string): string {
  let out = "";
  for (const ch of raw) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === "\n" || ch === "\r" || ch === "\t") out += " ";
    else if (code < 0x20 || code === 0x7f) continue;
    else if (code >= 0xd800 && code <= 0xdfff) continue; // lone surrogate: half an emoji
    else out += ch;
  }
  return out;
}

export const NAME_MAX = 14;

/** Original, family-friendly safety quips: generic funny answers for when a player is stuck. */
export const SAFETY_QUIPS: string[] = [
  "Two raccoons in a trench coat",
  "A strongly worded note from my cat",
  "Whatever my mom would say",
  "An unreasonable amount of glitter",
  "My browser history, but polite",
  "A goose with a tiny briefcase",
  "The last slice of pizza, sadly",
  "A very confident pigeon",
  "Something the group chat started",
  "A nap that got out of hand",
  "Three ducks in a little hat",
  "My Wi-Fi password, apparently",
  "A suspiciously cheerful potato",
  "Just a guy named Greg",
  "An emotional support cactus",
  "The dog ate my homework again",
];


export interface RoundDef {
  title: string;
  kicker: string;
  detail: string;
  pointsPerVote: number;
  accent: Accent;
}

export const ROUND_THREE: RoundDef = {
  title: "Round 3",
  kicker: "Purple",
  detail: "Prompts about every player. Every vote is worth 300.",
  pointsPerVote: 300,
  accent: "purple",
};

export const LIVE_ROUNDS: RoundDef[] = [
  {
    title: "Round 1",
    kicker: "Yellow",
    detail: "Four prompts each. A vote is worth 100.",
    pointsPerVote: 100,
    accent: "yellow",
  },
  {
    title: "Round 2",
    kicker: "Green",
    detail: "Four more. Every vote is worth 200.",
    pointsPerVote: 200,
    accent: "green",
  },
  ROUND_THREE,
];

export const PROMPTS = [
  "The worst thing to yell during a wedding vow",
  "A rejected slogan for the DMV",
  "What the family group chat renamed itself",
  "A terrible name for a new toothpaste",
  "The first rule of a very small cult",
  "Something you should never high-five about",
  "A movie sequel that explains too much",
  "The real reason the elevator music stopped",
  "What a GPS says when it has given up",
  "An item that should only be sold at 3 a.m.",
  "A perfume for people who love spreadsheets",
  "A law that would pass if toddlers ran Congress",
  "The worst thing to find in your cereal",
  "A rejected Olympic sport",
  "What your phone autocomplete is too honest about",
  "A museum exhibit that should not exist",
  "The title of your autobiography, written by your enemies",
  "Something a pirate would put on a résumé",
  "The worst ice cream flavor to bring to a funeral",
  "A warning label for Mondays",
  "What the statue is actually thinking",
  "A terrible superpower to have at the office",
  "The name of a restaurant that will not survive the month",
  "Something you should not laminate",
  "A holiday nobody should celebrate",
  "What aliens wrote on the comment card",
  "The title of a horror movie about office supplies",
  "Something that should never be scented",
  "A job interview question that ends the interview",
  "The worst theme for a cruise ship",
  "What the cat would title its memoir",
  "A sportscaster calling a very small event",
  "The name of a yoga pose invented out of spite",
  "Something you regret saying to a Roomba",
  "A cereal mascot's scandal",
  "The worst app someone could invent",
  "What the fortune cookie refused to print",
  "A terrible name for a babysitter",
  "The subtitle of a nature documentary gone wrong",
  "Something that does not belong in a time capsule",
  "The worst password hint",
  "What the snowman said in July",
  "A billboard on the highway to nowhere",
  "The name of a boy band made of substitute teachers",
  "Something you should never bedazzle",
  "A weather forecast with an attitude",
  "The worst thing to shout in a library",
  "A new emoji that would ruin Thanksgiving",
  "What the Wi-Fi network is actually called",
  "A children's book that got the tone wrong",
  "The worst filling for a fancy chocolate",
  "Something a knight would file a complaint about",
  "A college major that guarantees regret",
  "The title of a song about leftovers",
  "What the vending machine whispered",
  "A terrible reason to call an ambulance",
  "The name of a candle that clears a room",
  "Something you should not give a speech about",
  "A rejected slogan for a dentist",
  "What the moon would post online",
  "The worst team-building exercise",
  "A museum audio guide that is too honest",
  "Something that should not be inflatable",
  "The name of a shampoo for villains",
  "A traffic sign we still don't have",
  "What the leftovers say about you",
  "A terrible magic trick to perform",
  "The worst thing to monogram",
  "A podcast that should have stayed a thought",
  "Something you should never put in a blender",
  "The title of a romance novel set at the DMV",
  "A new rule for musical chairs",
  "What the houseplant is plotting",
  "The worst award a person can win",
  "A slogan for a very nervous airline",
  "Something a ghost would use a coupon on",
  "A breakfast cereal for people who have given up",
  "A rejected safety briefing",
  "What you named the group project",
  "The worst thing to hear from a barber",
  "A holiday card that should not have been sent",
  "Something you should not teach a parrot",
  "The title of a self-help book for goldfish",
  "A sport where the trophy is an apology",
];

export const HOUSE_ID = "__house__";
export const HOUSE_NAME = "The House";

/** Round 3 templates. {name} is replaced with a contestant's name. */
export const ROUND_THREE_TEMPLATES = [
  "{name}'s secret talent nobody asked about",
  "The worst superpower for {name}",
  "What {name} yells when the Wi-Fi dies",
  "A rejected campaign slogan for {name}",
  "{name}'s autobiography, written by enemies",
  "The weirdest thing in {name}'s fridge",
  "A warning label made just for {name}",
  "What {name} would name a pet rock",
  "{name}'s excuse for being late again",
  "The movie title of {name}'s life",
  "Something {name} should never be trusted with",
  "{name}'s terrible idea for a side hustle",
  "What {name} whispers to the GPS",
  "A holiday invented by {name}",
  "{name}'s go-to karaoke disaster",
  "The real reason {name} is banned from karaoke",
  "A slogan for {name}'s imaginary restaurant",
  "What {name} keeps in a locked drawer",
  "{name}'s most suspicious browser tab",
  "The award {name} would win by accident",
  "A pep talk {name} gives a houseplant",
  "What {name} would say to a dragon",
  "{name}'s rejected yearbook quote",
  "The worst gift {name} could regift",
  "A sport {name} would invent out of spite",
  "What {name}'s group chat calls {name}",
  "{name}'s plan if the power goes out",
  "The cereal mascot based on {name}",
  "Something {name} would laminate",
  "{name}'s opening line at a silent auction",
  "A law {name} would pass immediately",
  "What {name} orders when nobody is looking",
  "{name}'s backup career, honestly",
  "The theme song that plays when {name} enters",
  "A museum plaque about {name}",
  "What {name} would bring to a desert island",
];

export const ROUND_THREE_PROMPTS = [
  "The footnote a dragon would add to a ceasefire",
  "What the night-shift gargoyle files in its incident report",
  "A eulogy for a houseplant that outlived three roommates",
  "The secret clause in a contract signed with a raccoon",
  "What the last payphone in town confesses at closing",
  "A toast delivered by the villain's understudy",
  "The rejected chapter title from a cookbook written by a lighthouse",
  "Something the moon keeps in a locked drawer",
  "A complaint letter from a haunted elevator to building management",
  "The pep talk a retired mascot gives before a spelling bee",
  "What the oracle charges extra to leave unsaid",
  "A field guide entry for a creature that only appears in group chats",
  "The inscription on a trophy nobody was brave enough to claim",
  "What a time traveler packed for a Tuesday that never happened",
  "The house rule a submarine adds after one very long voyage",
  "A weather report written by someone who lost an argument with a cloud",
  "The apology note taped to a cursed office chair",
  "What the backup singer whispers during the key change",
  "A museum placard for an artifact that refuses to be explained",
  "The last line of a bedtime story told by a night-shift security guard",
  "Something a chess clock would say if it could unionize",
  "The name of a support group for people haunted by unread emails",
  "A wedding toast from the person who brought the wrong cake",
  "What the vending machine puts in the suggestion box",
  "The missing verse of a sea shanty about office politics",
  "A warning carved into the handle of a borrowed umbrella",
  "The review a food critic writes after eating only the garnish",
  "What the spare key knows and will not tell the landlord",
  "A pep rally chant for a team that only plays in the rain",
  "The caption under a yearbook photo nobody wants reprinted",
  "Something the hotel bible has underlined in three different inks",
  "A job posting for the person who apologizes to the printer",
  "The secret menu item named after a minor municipal scandal",
  "What the scarecrow files as a noise complaint",
  "A lullaby written for a smoke alarm with stage fright",
  "The fine print on a coupon that only works during a blackout",
  "Something a retired magician refuses to explain at dinner",
  "The title of a TED talk given by a very tired crossing guard",
  "A postcard from a town that exists only on Tuesdays",
  "What the group project ghost leaves in the shared document",
  "The oath sworn by the last person holding the aux cord",
  "A nature documentary line about the office microwave",
  "The reason the town clock runs four minutes fast on purpose",
  "Something you whisper to a locked filing cabinet",
  "A breakup text written by a GPS that took it personally",
  "The acceptance speech for an award given to the wrong twin",
  "What the night librarian stamps on a book that came back changed",
  "A recipe card found inside a wall during a very quiet renovation",
];

export function cleanAnswer(raw: string): string {
  // Normalize and trim first, so leading spaces or line breaks never eat into the limit.
  return truncateAnswer(normalizeAnswerInput(raw).replace(/\s+/g, " ").trim());
}

export function cleanName(raw: string): string | null {
  const name = raw.replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
  if (!name) return null;
  if (!/^[A-Za-z0-9][A-Za-z0-9 '._-]*$/.test(name)) return null;
  return name;
}

export function cleanCode(raw: string): string | null {
  const code = raw.toUpperCase().replace(/\s+/g, "");
  if (code.length !== 4) return null;
  if (![...code].every((ch) => ROOM_ALPHABET.includes(ch))) return null;
  return code;
}
