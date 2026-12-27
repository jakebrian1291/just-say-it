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
  "My in-laws, unfortunately",
  "A strongly worded roast",
  "Whatever my boss wrote about me",
  "An excuse nobody believed",
  "My browser history, but polite",
  "A goose with a grudge",
  "The last slice, stolen",
  "A very smug pigeon",
  "Something the group chat leaked",
  "A nap that ruined dinner",
  "Just Greg, being shady",
  "My Wi-Fi password, apparently",
  "A suspiciously rude potato",
  "The family feud, again",
  "An emotional support excuse",
  "The dog ate the apology",
];

export const MATURE_PROMPTS = [
  "The most fucked-up thing to confess to a priest",
  "What the devil says when a politician arrives in hell",
  "The worst fucking thing to yell at a funeral",
  "A slogan for a politician who sold his soul",
  "What hell's suggestion box is full of",
  "The rudest last words before getting fired",
  "Something you should never say to a grieving widow",
  "A eulogy that gets you punched",
  "The most fucked-up thing in your search history",
  "What your ex screams when the cops show up",
  "A campaign ad written by Satan",
  "The worst toast at a wedding that should not happen",
  "Something the devil would put on a resume",
  "A warning label for cheap whiskey and bad ideas",
  "The real reason you got banned from the bar",
  "What God mutters after reading the news",
  "A terrible name for a cult that worships greed",
  "The most savage roast of your entire bloodline",
  "Something you should never confess in a deposition",
  "A billboard roasting a corrupt senator",
  "The worst thing to say when the will is read",
  "What the hangover demon demands as payment",
  "A slogan for hell's customer service",
  "The most fucked-up icebreaker at a funeral",
  "Something you regret texting your boss at 2 a.m.",
  "A rejected slogan for a prison gift shop",
  "The rudest thing to carve on a tombstone",
  "What your landlord says while changing the locks",
  "A pep talk from Satan before a job interview",
  "The worst thing to yell during a hostage-quiet dinner",
  "Something a crooked politician hides in the freezer",
  "A holiday card from hell",
  "The real reason the divorce lawyer bought a boat",
  "What the devil charges extra for",
  "A roast so savage it ends the friendship",
  "The most embarrassing drunk text you sent",
  "Something you should never say to a cop, ever",
  "A slogan for a bar that lost its liquor license",
  "The worst thing to find in a crime-scene fridge",
  "What your enemies put in your obituary",
  "A terrible excuse for missing court",
  "The most fucked-up family secret at Thanksgiving",
  "Something the IRS would laugh at, then audit",
  "A campaign slogan for a professional asshole",
  "The rudest fortune cookie in hell",
  "What the priest says after hearing too much",
  "A warning label for people who ruin weddings",
  "The worst thing to shout at a wake",
  "Something you should never admit under oath",
  "A billboard for a town that deserves it",
  "The real reason nobody claims your leftovers",
  "What hell's Yelp reviews complain about",
  "A toast that gets you thrown out of the reception",
  "The most savage thing to put on a birthday cake",
  "Something a villain would confess to his lawyer",
  "A slogan for a gym full of hungover quitters",
  "The worst fucking gift to regift",
  "What your boss says while walking you out",
  "A rejected safety briefing from hell",
  "The most fucked-up thing to say at brunch",
  "Something you should never tattoo on a dare",
  "A eulogy written by the person you owed money",
  "The rudest thing to say to a bride's mother",
  "What the devil posts after a bad day",
  "A terrible name for a pyramid scheme from hell",
  "The worst thing to hear from your divorce lawyer",
  "Something you regret saying to a judge",
  "A holiday for people who hate their relatives",
  "The most fucked-up excuse for calling in dead",
  "What the group chat leaked to your boss",
  "A roast that gets you uninvited forever",
  "The worst thing to say during a moment of silence",
  "Something a corrupt mayor would deny under oath",
  "A slogan for an airline that lost your dignity",
  "The real reason hell has a suggestion box",
  "What your in-laws say when you leave the room",
  "A terrible toast from the bitter ex, uncensored",
  "The most savage yearbook quote, uncensored",
  "Something you should never say to a widow's lawyer",
  "A warning label for your worst personality trait",
  "The worst thing to yell when the cops arrive",
  "What hell's welcome sign actually says",
  "A campaign promise written in bad faith",
  "The most fucked-up thing to bring to a potluck",
];
export const MATURE_ROUND_THREE_TEMPLATES = [
  "{name}'s unhinged rant after getting banned from the bar",
  "The most fucked-up thing {name} confessed to a priest",
  "What the devil says when {name} arrives in hell",
  "{name}'s worst habit, according to their enemies",
  "The scandal {name} would start by accident",
  "What {name} yells after a disastrous date",
  "A rejected obituary headline for {name}",
  "{name}'s memoir, written by a bitter rival",
  "The most suspicious thing in {name}'s fridge",
  "A warning label tattooed on {name}'s forehead",
  "What {name} would confess at 2 a.m., drunk",
  "{name}'s bullshit excuse for missing the wedding",
  "The horror-movie title of {name}'s Monday",
  "Something {name} should never be handed",
  "{name}'s terrible get-rich-quick scam",
  "What {name} mutters while getting fired",
  "A holiday {name} invented out of pure spite",
  "{name}'s karaoke song, and the damage",
  "The real reason {name} got kicked out",
  "A slogan for {name}'s doomed, cursed food truck",
  "What {name} hides from the group chat",
  "{name}'s most incriminating search",
  "The award {name} wins for terrible decisions",
  "A pep talk {name} gives while everything burns",
  "What {name} would bribe the devil with",
  "{name}'s yearbook quote, finally honest",
  "The worst gift {name} ever regifted",
  "A sport {name} cheats at, proudly",
  "What rivals call {name} behind their back",
  "{name}'s plan when the rent is late",
  "The cereal scandal based on {name}",
  "Something {name} would deny under oath",
  "{name}'s opening line that gets them thrown out",
  "A law {name} would pass out of spite",
  "What {name} orders after a brutal breakup",
  "{name}'s backup career, brutally honest",
  "The theme song for {name}'s downfall",
  "A plaque about {name}'s worst decision",
  "What {name} packs to flee the country",
  "{name}'s savage toast that ruins the wedding",
];
export const MATURE_SAFETY_QUIPS = [
  "A raccoon with a fake ID",
  "Whatever my therapist warned about",
  "My browser history, uncensored",
  "A goose that knows too much",
  "The last beer, and the regret",
  "A pigeon with a vendetta",
  "Something the group chat leaked",
  "A hangover and a lawsuit",
  "Just Greg, and Greg is lying",
  "An emotional support hangover",
  "The dog ate the damn evidence",
  "A strongly worded threat from HR",
  "My alibi, which is worse",
  "A cursed coupon for bad decisions",
  "Two possums and a lawsuit",
  "Hell's suggestion box",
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
  "The brutally honest reason your in-laws hate you",
  "A campaign slogan for a corrupt politician",
  "The rudest thing to say at a family reunion",
  "A terrible excuse for missing your best friend's wedding",
  "What your boss really thinks of your presentation",
  "The worst thing to yell when the priest says speak now",
  "A rejected slogan for a shady used-car lot",
  "What the group chat says about you when you leave",
  "A roast that ends Thanksgiving dinner",
  "The real reason you got uninvited from the reunion",
  "Something you should never say to your mother-in-law",
  "A motto for people who peaked in high school",
  "The worst wedding toast from a bitter ex",
  "What HR writes in your permanent file",
  "A billboard roasting your hometown",
  "The most passive-aggressive office email",
  "Something a politician would swear is true",
  "A terrible name for a pyramid scheme",
  "The worst gift to regift to your in-laws",
  "What your landlord says when the rent is late",
  "A slogan for a gym full of quitters",
  "The rudest fortune cookie message",
  "Something you should never confess at dinner",
  "A campaign ad against your annoying neighbor",
  "The worst thing to say to a cop, politely",
  "What the family group chat renamed you",
  "A eulogy that is a little too honest",
  "The real reason the wedding got called off",
  "Something your ex would put on a billboard",
  "A rejected slogan for a corrupt mayor",
  "The worst icebreaker at a work retreat",
  "What your dog would say if it could roast you",
  "A holiday card that starts a family feud",
  "The most embarrassing thing in your search history",
  "Something you should never say to a bride",
  "A pep talk from a coach who hates the team",
  "The worst thing to shout during a eulogy",
  "What aliens wrote after meeting politicians",
  "A terrible toast for a shotgun-quiet wedding",
  "The rudest thing to put on a business card",
  "Something you should not say to your boss",
  "A slogan for a restaurant with one star",
  "The real reason nobody sits next to you",
  "What the will actually says about you",
  "A roast disguised as a compliment",
  "The worst pickup line for a terrible date",
  "Something a villain would put on a resume",
  "A warning label for your personality",
  "The most honest thing on your dating profile",
  "What your in-laws whisper at Christmas",
  "A rejected slogan for a tax auditor",
  "The worst thing to hear from your dentist",
  "Something you should never post about your boss",
  "A campaign promise nobody believes",
  "The rudest auto-reply from customer service",
  "What the group project says about you",
  "A terrible name for a multilevel marketing cult",
  "The worst thing to bring to a potluck",
  "Something you regret saying to your landlord",
  "A slogan for a politician caught lying",
  "The most savage yearbook quote",
  "What your mother-in-law wrote in the card",
  "A roast for someone who still lives with mom",
  "The worst thing to say at a job interview",
  "Something you should never admit at brunch",
  "A billboard for a town everyone wants to leave",
  "The real reason your friends hide the aux cord",
  "What the priest is thinking during your confession",
  "A terrible excuse for forgetting an anniversary",
  "The rudest thing to monogram",
  "Something you should not say to a grieving widow",
  "A slogan for a lawyer who always loses",
  "The worst thing to yell at a referee",
  "What your ex named their new pet",
  "A holiday nobody invited you to",
  "The most embarrassing reason to call in sick",
  "Something a corrupt cop would write in a report",
  "A toast that ruins the reception",
  "The worst thing to find in your partner's texts",
  "What the office microwave knows about you",
  "A rejected slogan for a diet scam",
  "The rudest thing to say to a waiter",
  "Something you should never say to your in-laws",
  "A campaign slogan for a professional liar",
];

export const HOUSE_ID = "__house__";
export const HOUSE_NAME = "The House";

/** Round 3 templates. {name} is replaced with a contestant's name. */
export const ROUND_THREE_TEMPLATES = [
  "The brutally honest reason {name}'s in-laws hate them",
  "{name}'s most embarrassing reason to call in sick",
  "A campaign slogan for {name}, professional disappointment",
  "The rudest nickname {name}'s group chat uses",
  "What {name} yells when the Wi-Fi dies",
  "{name}'s terrible excuse for missing the wedding",
  "The worst thing {name} could say at a funeral",
  "A warning label made just for {name}",
  "{name}'s autobiography, written by their enemies",
  "The real reason {name} got uninvited",
  "Something {name} should never say to their boss",
  "{name}'s most suspicious browser tab",
  "A roast {name} deserves at Thanksgiving",
  "What {name}'s in-laws whisper at Christmas",
  "{name}'s rejected yearbook quote",
  "The worst gift {name} could regift",
  "A slogan for {name}'s doomed side hustle",
  "What {name} would deny under oath",
  "{name}'s excuse for being late again",
  "The movie title of {name}'s bad decisions",
  "Something {name} should never be trusted with",
  "{name}'s most passive-aggressive text",
  "A holiday {name} invented out of spite",
  "What {name}'s dog would roast them for",
  "{name}'s karaoke disaster, in one sentence",
  "The real reason {name} lost karaoke night",
  "A slogan for {name}'s imaginary failing restaurant",
  "What {name} keeps in a locked drawer",
  "The award {name} would win for bad decisions",
  "{name}'s opening line that clears the room",
  "A law {name} would pass out of spite",
  "What {name} orders when nobody is looking",
  "{name}'s backup career, honestly",
  "The theme song for {name} entering a room",
  "A museum plaque about {name}'s worst habit",
  "What {name} packs to avoid a family reunion",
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
