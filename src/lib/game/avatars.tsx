import type { CSSProperties } from "react";
import type { PublicPlayer } from "@/lib/game/types";

export const AVATAR_COUNT = 8;

export type AvatarMood = "idle" | "happy" | "hyped" | "shocked" | "winner" | "chomp";

interface AvatarPalette {
  body: string;
  shade: string;
  cheek: string;
  shape: "bean" | "puff" | "pill" | "star" | "drop" | "square" | "pear" | "cloud";
  accessory: "none" | "tuft" | "antennae" | "horns" | "bow" | "cap" | "crown" | "spikes";
}

const PALETTES: AvatarPalette[] = [
  { body: "#ff5c7c", shade: "#d9365b", cheek: "#ff9eb2", shape: "bean", accessory: "tuft" },
  { body: "#38bdf8", shade: "#0284c7", cheek: "#7dd3fc", shape: "puff", accessory: "antennae" },
  { body: "#facc15", shade: "#ca8a04", cheek: "#fef08a", shape: "pill", accessory: "spikes" },
  { body: "#4ade80", shade: "#16a34a", cheek: "#86efac", shape: "square", accessory: "tuft" },
  { body: "#c084fc", shade: "#9333ea", cheek: "#e9d5ff", shape: "drop", accessory: "horns" },
  { body: "#fb923c", shade: "#ea580c", cheek: "#fed7aa", shape: "pear", accessory: "cap" },
  { body: "#2dd4bf", shade: "#0d9488", cheek: "#99f6e4", shape: "cloud", accessory: "bow" },
  { body: "#f472b6", shade: "#db2777", cheek: "#fbcfe8", shape: "star", accessory: "antennae" },
];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function avatarPaletteFor(seed: string, index?: number): AvatarPalette {
  const idx = typeof index === "number" ? Math.abs(index) % PALETTES.length : hashSeed(seed) % PALETTES.length;
  return PALETTES[idx] ?? PALETTES[0];
}

function BodyShape({ shape, body, shade }: { shape: AvatarPalette["shape"]; body: string; shade: string }) {
  const stroke = "#0e172a";
  switch (shape) {
    case "bean":
      return (
        <>
          <path d="M24 76 C14 70, 14 34, 28 24 C42 14, 68 16, 78 30 C88 44, 84 74, 70 82 C56 90, 34 84, 24 76 Z" fill={body} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
          <path d="M28 32 C34 24, 48 22, 58 26" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" opacity="0.55" fill="none" />
          <path d="M72 74 C60 83, 38 82, 28 74" stroke={shade} strokeWidth="5" strokeLinecap="round" opacity="0.4" fill="none" />
        </>
      );
    case "puff":
      return (
        <>
          <path d="M50 16 C64 14, 78 24, 80 38 C88 46, 86 64, 76 74 C70 84, 58 88, 50 86 C40 88, 28 82, 24 72 C14 64, 14 46, 22 38 C24 24, 36 16, 50 16 Z" fill={body} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
          <path d="M32 28 C38 23, 48 22, 56 24" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" opacity="0.55" fill="none" />
        </>
      );
    case "pill":
      return (
        <>
          <rect x="20" y="18" width="60" height="68" rx="30" fill={body} stroke={stroke} strokeWidth="5" />
          <path d="M32 30 C38 24, 50 24, 58 26" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" opacity="0.55" fill="none" />
          <path d="M30 78 C42 82, 58 82, 70 78" stroke={shade} strokeWidth="4" strokeLinecap="round" opacity="0.35" fill="none" />
        </>
      );
    case "square":
      return (
        <>
          <rect x="18" y="20" width="64" height="64" rx="18" fill={body} stroke={stroke} strokeWidth="5" />
          <path d="M28 30 L52 30" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" opacity="0.55" />
        </>
      );
    case "drop":
      return (
        <>
          <path d="M50 14 C64 28, 82 46, 80 64 C78 80, 66 86, 50 86 C34 86, 22 80, 20 64 C18 46, 36 28, 50 14 Z" fill={body} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
          <path d="M36 42 C40 34, 46 28, 50 24" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" opacity="0.55" fill="none" />
        </>
      );
    case "pear":
      return (
        <>
          <path d="M50 16 C64 16, 70 28, 72 40 C82 50, 84 68, 74 78 C66 86, 34 86, 26 78 C16 68, 18 50, 28 40 C30 28, 36 16, 50 16 Z" fill={body} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
          <path d="M38 26 C44 22, 52 22, 58 25" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" opacity="0.55" fill="none" />
        </>
      );
    case "cloud":
      return (
        <>
          <path d="M28 82 C16 82, 12 68, 18 58 C14 46, 22 32, 34 32 C38 20, 56 16, 66 26 C78 24, 88 38, 82 52 C88 64, 82 82, 68 82 Z" fill={body} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
          <path d="M40 28 C46 24, 54 24, 60 28" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" opacity="0.55" fill="none" />
        </>
      );
    case "star":
      return (
        <>
          <path d="M50 14 C58 14, 64 24, 74 28 C84 32, 86 44, 80 54 C84 66, 78 78, 66 82 C58 86, 42 86, 34 82 C22 78, 16 66, 20 54 C14 44, 16 32, 26 28 C36 24, 42 14, 50 14 Z" fill={body} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
          <path d="M36 30 C44 24, 54 24, 60 28" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" opacity="0.55" fill="none" />
        </>
      );
  }
}

function Accessory({ kind, winner }: { kind: AvatarPalette["accessory"]; winner?: boolean }) {
  const stroke = "#0e172a";
  if (winner) {
    return (
      <path d="M30 22 L34 6 L44 15 L50 4 L56 15 L66 6 L70 22 Z" fill="#ffd000" stroke={stroke} strokeWidth="4" strokeLinejoin="round" />
    );
  }
  switch (kind) {
    case "tuft":
      return <path d="M44 18 C42 8, 50 6, 52 14 C56 6, 64 10, 58 18" fill="none" stroke={stroke} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />;
    case "antennae":
      return (
        <>
          <path d="M38 18 L32 8" stroke={stroke} strokeWidth="4" strokeLinecap="round" />
          <circle cx="31" cy="7" r="4.5" fill="#ffd000" stroke={stroke} strokeWidth="3.5" />
          <path d="M62 18 L68 8" stroke={stroke} strokeWidth="4" strokeLinecap="round" />
          <circle cx="69" cy="7" r="4.5" fill="#ffd000" stroke={stroke} strokeWidth="3.5" />
        </>
      );
    case "horns":
      return (
        <>
          <path d="M30 24 L22 10 L38 18 Z" fill="#fef08a" stroke={stroke} strokeWidth="4" strokeLinejoin="round" />
          <path d="M70 24 L78 10 L62 18 Z" fill="#fef08a" stroke={stroke} strokeWidth="4" strokeLinejoin="round" />
        </>
      );
    case "spikes":
      return <path d="M36 18 L42 7 L49 16 L54 6 L61 18" fill="#ffffff" stroke={stroke} strokeWidth="4" strokeLinejoin="round" />;
    case "bow":
      return (
        <g transform="translate(50 16)">
          <path d="M0 0 L-12 -7 L-10 7 Z" fill="#ff5c7c" stroke={stroke} strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M0 0 L12 -7 L10 7 Z" fill="#ff5c7c" stroke={stroke} strokeWidth="3.5" strokeLinejoin="round" />
          <circle cx="0" cy="0" r="4" fill="#ffd000" stroke={stroke} strokeWidth="3" />
        </g>
      );
    case "cap":
      return <path d="M30 22 C36 10, 64 10, 70 22 L78 24 L28 24 Z" fill="#1e56d9" stroke={stroke} strokeWidth="4" strokeLinejoin="round" />;
    default:
      return null;
  }
}

export function QuipAvatar({
  seed,
  index,
  size = 56,
  mood = "idle",
  className = "",
  style,
}: {
  seed: string;
  index?: number;
  size?: number;
  mood?: AvatarMood;
  className?: string;
  style?: CSSProperties;
}) {
  const palette = avatarPaletteFor(seed, index);
  const stroke = "#0e172a";
  const cls = className ? "shrink-0 select-none " + className : "shrink-0 select-none";

  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={cls} style={style} aria-hidden="true">
      <BodyShape shape={palette.shape} body={palette.body} shade={palette.shade} />
      <Accessory kind={palette.accessory} winner={mood === "winner"} />
      <ellipse cx="30" cy="58" rx="6" ry="3.8" fill={palette.cheek} opacity="0.85" />
      <ellipse cx="70" cy="58" rx="6" ry="3.8" fill={palette.cheek} opacity="0.85" />
      {mood === "hyped" || mood === "winner" || mood === "chomp" ? (
        <>
          <path d="M31 48 Q38 39 45 48" fill="none" stroke={stroke} strokeWidth="5" strokeLinecap="round" />
          <path d="M55 48 Q62 39 69 48" fill="none" stroke={stroke} strokeWidth="5" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="38" cy="46" r="7.5" fill="#ffffff" stroke={stroke} strokeWidth="4" />
          <circle cx="62" cy="46" r="7.5" fill="#ffffff" stroke={stroke} strokeWidth="4" />
          <circle cx={mood === "shocked" ? 38 : 40} cy="46" r="3.4" fill={stroke} />
          <circle cx={mood === "shocked" ? 62 : 64} cy="46" r="3.4" fill={stroke} />
          <circle cx="36.5" cy="43.5" r="1.6" fill="#ffffff" />
          <circle cx="60.5" cy="43.5" r="1.6" fill="#ffffff" />
        </>
      )}
      {mood === "shocked" ? (
        <ellipse cx="50" cy="64" rx="7" ry="8" fill="#0e172a" />
      ) : mood === "chomp" ? (
        <g className="qp-mouth-chomp">
          <ellipse cx="50" cy="65" rx="15" ry="12" fill="#0e172a" stroke={stroke} strokeWidth="3.5" />
          <ellipse cx="50" cy="71" rx="8" ry="4" fill="#ff5c7c" />
        </g>
      ) : mood === "hyped" || mood === "winner" ? (
        <>
          <path d="M36 58 Q50 76 64 58 Z" fill="#0e172a" stroke={stroke} strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M43 66 Q50 71 57 66" fill="#ff5c7c" />
        </>
      ) : mood === "happy" ? (
        <path d="M38 59 Q50 70 62 59" fill="none" stroke={stroke} strokeWidth="4.8" strokeLinecap="round" />
      ) : (
        <path d="M40 61 Q50 67 60 60" fill="none" stroke={stroke} strokeWidth="4.5" strokeLinecap="round" />
      )}
    </svg>
  );
}

/** Character index for a player: their pick, otherwise the automatic one by join order. */
export function avatarIndexFor(player: Pick<PublicPlayer, "avatar"> | null | undefined, fallback: number): number {
  return player && typeof player.avatar === "number" ? player.avatar : fallback;
}
