# Handoff: Just Say It

Owner: Shuri. Tars is only the courier. Hand this repo to Shuri and stop. Do not rename the game.

## What it is

Phone-and-TV party game. One screen hosts. Everyone else joins from a phone with a 4-letter room code or the QR on the TV.

- 2 to 8 players.
- Each player answers **4 prompts** per live round (not 2).
- Round 1 is **yellow**. A vote is worth 100.
- Round 2 is **green**. A vote is worth 200.
- A unanimous vote stamps **JUST SAY IT** and doubles those points.
- Round 3 is **purple**. A vote is worth 300. It uses the harder `ROUND_THREE_PROMPTS` pool, then the podium.

## Where the game lives

- Rules and prompt pools: `src/lib/game/content.ts` (`LIVE_ROUNDS`, `ROUND_THREE`, `PROMPTS`, `ROUND_THREE_PROMPTS`, `PROMPTS_PER_PLAYER = 4`)
- Pure state machine: `src/lib/game/engine.ts` (pairings, tick, lock, vote, score, advance). Tests: `src/lib/game/engine.test.ts`
- Server rooms (Postgres JSON, serial queue, 12h expiry): `src/lib/game/api.ts`
- TV: `src/routes/tv.$code.tsx` and `src/components/game/tv-view.tsx`
- Phone: `src/routes/play.$code.tsx` and `src/components/game/phone-view.tsx`
- Home, QR, polling: `src/routes/index.tsx`, `src/components/game/qr-card.tsx`, `src/components/game/use-room.ts`
- Rooms table: `migrations/0002_just_say_it.sql`

Stack: TanStack Start, Tailwind v4, Neon in production and PGLite in preview. Polling, not WebRTC. Host token and player token live in localStorage.

## Verified

Engine tests cover pairings for 2–8 players and a full three-round show: yellow 100, green 200, purple 300, unanimous doubles, then the podium. Keep yellow and green as they are.
