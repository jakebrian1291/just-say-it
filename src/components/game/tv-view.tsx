import { useEffect, useRef, useState, type CSSProperties } from "react";
import { FitText, useViewportHeight } from "@/components/game/fit-text";
import { Link } from "@tanstack/react-router";
import {
  Check,
  Crown,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Music,
  Sparkles,
  Tv,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { ACCENT, TimerChip, Wordmark, endsAtOf, useServerNow } from "@/components/game/chrome";
import { QrCard } from "@/components/game/qr-card";
import { StudioStage, type StudioTheme } from "@/components/game/studio-stage";
import { useGameAudio } from "@/components/game/use-chime";
import { useHostVoice } from "@/components/game/use-host-voice";
import { useRoom } from "@/components/game/use-room";
import { useTvMode } from "@/components/game/use-tv-mode";
import { QuipAvatar, avatarIndexFor, avatarPaletteFor } from "@/lib/game/avatars";
import { LIVE_ROUNDS } from "@/lib/game/content";
import { hostBeatKey, type HostPersona } from "@/lib/game/host-voice";
import { playChomp, playScoreTick, playUiClick, primeAudio } from "@/lib/game/sfx";
import type { PublicMatchup, PublicPhase, PublicPlayer, PublicRoom } from "@/lib/game/types";

/** Answers must be visible at least this long before voting opens. */
const MIN_ANSWER_SHOW_MS = 3000;

/** Muted host: give players time to read the prompt and both answers themselves. */
function mutedReadMs(matchup: PublicMatchup | null): number {
  const chars = matchup ? matchup.prompt.length + matchup.aText.length + matchup.bText.length : 80;
  return Math.min(18_000, Math.max(7_000, 3_000 + chars * 60));
}

export function TvScreen({ code, token }: { code: string; token: string | null }) {
  const as = token ? "host" : "audience";
  const roomApi = useRoom(code, as, token ?? "");
  const result = roomApi.result;
  const serverNow = result?.ok ? result.serverNow : Date.now();
  const now = useServerNow(serverNow, roomApi.receivedAt);

  const { tvMode, fullscreen, enable, disable, toggle } = useTvMode();
  const [resetArmed, setResetArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const primaryRef = useRef<() => Promise<void>>(async () => undefined);
  const toggleRef = useRef(toggle);
  const disableRef = useRef(disable);
  const tvModeRef = useRef(tvMode);
  toggleRef.current = toggle;
  disableRef.current = disable;
  tvModeRef.current = tvMode;

  const you = result?.ok ? result.you : null;
  const room = result?.ok ? result.room : null;
  const remaining = room ? endsAtOf(room.phase) : null;
  const clock = remaining == null ? null : Math.max(0, remaining - now);

  const { voiceOn, toggleVoice, persona, togglePersona, currentLine, speaking, needsAudioUnlock, unlockAudio, scriptDone } =
    useHostVoice(room, clock);
  // While the host is still reading the answers, voting is locked and its clock hasn't started.
  const readingAnswers = room?.phase.name === "vote" && room.phase.votesOpen === false;
  const shownClock = readingAnswers ? null : clock;
  const { musicOn, toggleMusic, sfxOn, toggleSfx } = useGameAudio(room, shownClock, speaking);

  const voiceToggleRef = useRef(toggleVoice);
  voiceToggleRef.current = toggleVoice;

  async function primary() {
    if (!token || !room || !you || you.role !== "host") return;
    // Voting reveals itself when everyone has voted or the timer ends.
    if (room.phase.name === "vote") return;
    primeAudio();
    playUiClick();
    setBusy(true);
    setNote("");
    const action =
      room.phase.name === "lobby"
        ? ({ type: "start", code, token } as const)
        : room.phase.name === "final"
          ? ({ type: "rematch", code, token } as const)
          : ({ type: "advance", code, token } as const);
    const res = await roomApi.run(action);
    if (!res.ok) setNote(res.message);
    setBusy(false);
    setResetArmed(false);
  }
  primaryRef.current = primary;

  // Tell the server voting may open once both answers are on screen and the host
  // has finished reading them aloud. Muted host: give everyone time to read them.
  // Audio blocked or speech stuck: the server opens voting after its fallback wait.
  const votePhase = room?.phase.name === "vote" ? room.phase : null;
  const readingKey =
    votePhase && votePhase.votesOpen === false
      ? `${votePhase.roundIndex}:${votePhase.matchupIndex}`
      : "";
  const isHostScreen = you?.role === "host";
  const readingSince = useRef<{ key: string; at: number }>({ key: "", at: 0 });
  useEffect(() => {
    if (!readingKey || !token || !isHostScreen || !votePhase || !room) return;
    if (readingSince.current.key !== readingKey) readingSince.current = { key: readingKey, at: Date.now() };
    const status = scriptDone && scriptDone.beat === hostBeatKey(room) ? scriptDone.status : null;
    if (!status || status === "blocked") return;
    const elapsed = Date.now() - readingSince.current.at;
    const wait =
      status === "muted"
        ? Math.max(0, mutedReadMs(room.matchup) - elapsed)
        : Math.max(0, MIN_ANSWER_SHOW_MS - elapsed);
    const roundIndex = votePhase.roundIndex;
    const matchupIndex = votePhase.matchupIndex;
    const timer = window.setTimeout(() => {
      void roomApi.run({ type: "openVotes", code, token, roundIndex, matchupIndex });
    }, wait);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readingKey, scriptDone, isHostScreen, token, code]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      if (event.key === "f" || event.key === "F") {
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        event.preventDefault();
        void toggleRef.current();
        return;
      }
      if (event.key === "Escape" && tvModeRef.current) {
        event.preventDefault();
        void disableRef.current();
        return;
      }
      if (event.key === "m" || event.key === "M") {
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        event.preventDefault();
        voiceToggleRef.current();
        return;
      }
      if (you?.role !== "host") return;
      if (event.key !== " " && event.key !== "Enter" && event.key !== "ArrowRight") return;
      if (target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement) return;
      event.preventDefault();
      void primaryRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [you?.role]);

  if (!result) {
    return (
      <main className={`qp-studio qp-studio-blue has-studio-3d grid place-items-center px-6 ${tvMode ? "tv-stage" : "min-h-dvh"}`}>
        <StudioStage theme="blue" variant="tv" phase="lobby" />
        <div className="qp-card rounded-3xl px-8 py-6">
          <p className={`font-display text-ink ${tvMode ? "text-5xl" : "text-3xl"}`}>
            {roomApi.netError ?? "Warming up the stage…"}
          </p>
        </div>
      </main>
    );
  }

  if (!result.ok || !room || !you) {
    return (
      <main className={`qp-studio qp-studio-blue has-studio-3d grid place-items-center px-6 text-center ${tvMode ? "tv-stage" : "min-h-dvh"}`}>
        <StudioStage theme="blue" variant="tv" phase="lobby" />
        <div className="qp-card rounded-3xl px-8 py-7">
          <p className={`font-display text-ink ${tvMode ? "text-5xl" : "text-3xl"}`}>
            {result.ok ? "Still connecting…" : result.message}
          </p>
          <Link to="/" className="qp-btn mt-5 inline-flex h-12 items-center rounded-2xl bg-yellow px-6 font-display text-xl text-ink">
            Back home
          </Link>
        </div>
      </main>
    );
  }

  const wash = room.phase.name !== "lobby" && room.phase.name !== "final";
  const studioTheme: StudioTheme = wash ? room.accent : "blue";
  const shell = `${wash ? ACCENT[room.accent] : "qp-studio qp-studio-blue"} has-studio-3d`;
  const host = you.role === "host";
  const shakeStage = room.phase.name === "reveal" && Boolean(room.matchup?.unanimous);

  const stage = (
    <div className={`flex min-h-0 flex-1 flex-col ${shakeStage ? "qp-screen-shake" : ""}`}>
      {/* TOP SHOW HEADER */}
      <header className="qp-tv-header flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Wordmark tv={tvMode} />
          <span className="rounded-2xl bg-ink px-3.5 py-1 font-display text-sm tracking-wider text-yellow qp-pill sm:text-base">
            {room.round
              ? room.round.title.toUpperCase()
              : room.phase.name === "final"
                ? "FINALE"
                : `ROOM ${room.code}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <TimerChip ms={shownClock} tv={tvMode} />
          <AudioToggleBtn
            on={musicOn}
            label={musicOn ? "Music" : "Music Off"}
            title="Toggle background music"
            onClick={() => {
              playUiClick();
              toggleMusic();
            }}
            icon={<Music className="size-4" aria-hidden />}
          />
          <AudioToggleBtn
            on={sfxOn}
            label={sfxOn ? "SFX" : "SFX Off"}
            title="Toggle sound effects"
            onClick={() => {
              playUiClick();
              toggleSfx();
            }}
            icon={sfxOn ? <Volume2 className="size-4" aria-hidden /> : <VolumeX className="size-4" aria-hidden />}
          />
          <AudioToggleBtn
            on={voiceOn}
            label={voiceOn ? "Host (M)" : "Host Off"}
            title="Toggle Host Voice (M)"
            onClick={() => {
              playUiClick();
              toggleVoice();
            }}
            icon={voiceOn ? <Mic className="size-4" aria-hidden /> : <MicOff className="size-4" aria-hidden />}
          />
          <PersonaToggleBtn persona={persona} onToggle={togglePersona} />
          <TvModeButton
            tvMode={tvMode}
            fullscreen={fullscreen}
            onToggle={() => {
              playUiClick();
              void toggle();
            }}
            onFullscreen={() => {
              playUiClick();
              void enable();
            }}
          />
        </div>
      </header>

      {needsAudioUnlock && (voiceOn || musicOn) ? (
        <button
          type="button"
          onClick={unlockAudio}
          className="qp-pop-in fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 cursor-pointer items-center gap-2.5 rounded-full border-4 border-ink bg-yellow px-6 py-3 font-display text-lg tracking-wide text-ink shadow-[6px_6px_0_0_#0e172a] transition hover:scale-105 active:scale-95 sm:text-xl"
        >
          <Volume2 className="size-6 shrink-0" aria-hidden />
          <span>Tap anywhere to turn on Host Voice &amp; Music</span>
        </button>
      ) : null}

      {/* LIVE ON-SCREEN HOST QUIP BANNER */}
      {currentLine ? (
        <div className={`mt-2.5 flex items-center gap-2.5 rounded-2xl bg-ink/92 px-4 text-paper qp-studio-chyron ${tvMode ? "py-2" : "py-1.5"}`}>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-yellow px-2.5 py-0.5 text-xs font-bold tracking-wider text-ink">
            <span className="studio-on-air-dot" aria-hidden />
            {persona === "classic" ? "HOST" : "RALLY HOST"}
          </span>
          <p className={`truncate font-semibold text-paper ${tvMode ? "text-xl" : "text-sm sm:text-base"}`}>
            {currentLine}
          </p>
        </div>
      ) : null}

      {you.hostMismatch ? (
        <p className="mt-2.5 rounded-2xl bg-paper px-4 py-2 text-sm font-bold text-ink qp-pill">
          Watching only — host controls stay on the screen that opened this room.
        </p>
      ) : null}

      {/* MAIN STAGE */}
      <section className="relative z-0 mt-3 flex min-h-0 flex-1 flex-col overflow-hidden">
        {room.phase.name === "lobby" ? (
          <LobbyStage
            code={code}
            players={room.players}
            host={host}
            tv={tvMode}
            onKick={(playerId) => {
              if (!token) return;
              playUiClick();
              void roomApi.run({ type: "kick", code, token, playerId });
            }}
          />
        ) : null}

        {room.phase.name === "intro" && room.round ? (
          <RoundIntroStage round={room.round} tv={tvMode} />
        ) : null}

        {room.phase.name === "writing" && room.round ? (
          <WritingStage players={room.players} tv={tvMode} />
        ) : null}

        {(room.phase.name === "vote" || room.phase.name === "reveal") && room.matchup ? (
          <MatchupStage
            phase={room.phase}
            matchup={room.matchup}
            players={room.players}
            tv={tvMode}
          />
        ) : null}

        {room.phase.name === "score" ? (
          <ScoreboardStage
            room={room}
            title={`After ${LIVE_ROUNDS[room.phase.roundIndex]?.title ?? "Round"}`}
            tv={tvMode}
          />
        ) : null}

        {room.phase.name === "round3" ? <RoundThreeStage tv={tvMode} /> : null}

        {room.phase.name === "final" ? <FinaleStage room={room} tv={tvMode} /> : null}
      </section>

      {/* BOTTOM HOST CONTROLS */}
      {note ? (
        <p className="mt-2 rounded-2xl bg-coral px-4 py-2 text-center font-bold text-paper qp-pill">{note}</p>
      ) : null}

      <footer className="relative z-40 mt-1.5 flex shrink-0 flex-wrap items-center justify-between gap-3">
        {room.phase.name === "lobby" ? (
          <p className={`rounded-full bg-ink/75 px-4 py-1 font-bold text-paper backdrop-blur-xs ${tvMode ? "text-xl" : "text-sm"}`}>
            {room.players.length < 2
              ? "Need at least 2 players to start!"
              : `${room.players.length} players ready · Press Space or Start! (or VIP ${room.players[0]?.name ?? ""} on their phone)${room.mature ? " · Mature mode ON" : ""}`}
          </p>
        ) : (
          <p className={`rounded-full bg-ink/70 px-3.5 py-1 font-bold text-paper/95 backdrop-blur-xs ${tvMode ? "text-lg" : "text-xs sm:text-sm"}`}>
            Space / Enter: Next · F: TV Mode · M: Host Voice
          </p>
        )}

        {host ? (
          <HostControls
            tv={tvMode}
            room={room}
            busy={busy}
            resetArmed={resetArmed}
            onReset={() => {
              playUiClick();
              if (!resetArmed) {
                setResetArmed(true);
                return;
              }
              if (!token) return;
              void roomApi.run({ type: "rematch", code, token });
              setResetArmed(false);
            }}
            onPrimary={() => void primary()}
          />
        ) : tvMode ? (
          <button
            type="button"
            onClick={() => void disable()}
            className="qp-btn h-11 rounded-2xl bg-paper px-4 font-bold text-ink"
          >
            Exit TV Mode
          </button>
        ) : null}
      </footer>
    </div>
  );

  const studioBackdrop = (
    <StudioStage
      theme={studioTheme}
      variant="tv"
      phase={room.phase.name}
      celebrate={shakeStage || room.phase.name === "final"}
    />
  );

  if (tvMode) {
    return (
      <main className={`${shell} tv-stage tv-overscan flex flex-col`}>
        {studioBackdrop}
        {stage}
      </main>
    );
  }

  return (
    <main className={`${shell} min-h-dvh px-4 py-4 sm:px-8 sm:py-6`}>
      {studioBackdrop}
      <div className="mx-auto flex min-h-[calc(100dvh-3rem)] w-full max-w-6xl flex-col">{stage}</div>
    </main>
  );
}

/* ===== SUB-STAGES ===== */

function LobbyStage({
  code,
  players,
  host,
  tv,
  onKick,
}: {
  code: string;
  players: PublicPlayer[];
  host: boolean;
  tv: boolean;
  onKick: (id: string) => void;
}) {
  const crowded = players.length > 4;
  return (
    <div className="rise mx-auto grid min-h-0 w-full max-w-[95%] flex-1 gap-4 lg:grid-cols-[1.55fr_0.65fr]">
      {/* Left: 3D-extruded Room Code Marquee + Open 3D Stage Contestant Podiums */}
      <div className="flex min-h-0 flex-col gap-3">
        <div className={`qp-card qp-card-3d qp-card-tilt-l shrink-0 rounded-3xl ${tv ? "px-5 py-3" : "p-5"}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className={`font-bold tracking-widest text-electric ${tv ? "text-xs sm:text-sm" : "text-xs"}`}>
                JOIN ON YOUR PHONE · ENTER ROOM CODE
              </p>
              <p className={`mt-0.5 font-semibold text-ink/75 ${tv ? "text-xs sm:text-sm" : "text-xs sm:text-sm"}`}>
                2–8 players · 4 prompts/round · Yellow (100) → Green (200) → Purple (300)
              </p>
            </div>
            <div className="flex items-center gap-2 sm:gap-2.5">
              {code.split("").map((letter, idx) => (
                <span
                  key={idx}
                  className={`grid place-items-center rounded-2xl bg-yellow font-display leading-none text-ink qp-code-block ${
                    tv ? "h-[clamp(3.1rem,8vh,5.6rem)] min-w-[clamp(3rem,7.2vh,5.2rem)] px-3 text-[clamp(1.9rem,5.2vh,3.8rem)]" : "h-14 w-14 text-4xl sm:h-16 sm:w-16 sm:text-5xl"
                  }`}
                >
                  {letter}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Open 3D Stage Floor with Individual 3D Contestant Podiums */}
        <div className="flex min-h-0 flex-1 flex-col justify-end px-2 pb-1">
          <div className="mb-1 flex shrink-0 items-center justify-between">
            <span className="inline-flex items-center gap-2 rounded-full bg-ink/80 px-4 py-1 font-display text-sm tracking-wider text-yellow qp-pill sm:text-base">
              ON STAGE · {players.length}/8 PLAYERS
            </span>
          </div>

          {players.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-4 text-center">
              <div className="flex items-end gap-5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="qp-stage-podium w-28">
                    <div className="qp-stage-podium-avatar">
                      <QuipAvatar
                        seed={`wait-${i}`}
                        index={i}
                        size={tv ? 66 : 52}
                        mood={i === 1 ? "hyped" : "happy"}
                        className="qp-avatar-bob"
                        style={{ animationDelay: `${i * 0.35}s` }}
                      />
                    </div>
                    <div className="qp-stage-podium-desk">
                      <div className="qp-stage-podium-rim" />
                      <span className="font-display text-sm text-paper/80">OPEN</span>
                    </div>
                    <div className="qp-stage-podium-shadow" />
                  </div>
                ))}
              </div>
              <p className={`qp-title-sm mt-3 text-paper ${tv ? "text-3xl" : "text-xl"}`}>
                Scan the QR code to take your podium!
              </p>
            </div>
          ) : (
            <ul
              className={`qp-podium-grid ${crowded ? "qp-podium-grid-crowded" : "qp-podium-grid-open"} grid min-h-0 flex-1 grid-cols-2 items-end gap-x-4 gap-y-2 sm:grid-cols-4 ${
                crowded ? "grid-rows-2" : "pb-2"
              }`}
            >
              {players.map((player, index) => (
                <li
                  key={player.id}
                  className={`qp-pop-in qp-stage-podium ${player.connected ? "" : "opacity-55"}`}
                  style={{ animationDelay: `${index * 60}ms` }}
                >
                  {host ? (
                    <button
                      type="button"
                      aria-label={`Remove ${player.name}`}
                      onClick={() => onKick(player.id)}
                      className="absolute top-0 right-1 z-20 grid size-6 place-items-center rounded-full border-2 border-paper bg-ink text-paper hover:bg-coral"
                    >
                      <X className="size-3.5" />
                    </button>
                  ) : null}
                  <div className="qp-stage-podium-avatar">
                    <QuipAvatar
                      seed={player.id}
                      index={avatarIndexFor(player, index)}
                      size={tv ? (crowded ? 52 : 76) : 56}
                      mood="happy"
                      className="qp-avatar-bob"
                      style={{ animationDelay: `${index * 0.18}s` }}
                    />
                  </div>
                  <div className="qp-stage-podium-desk">
                    <div className="qp-stage-podium-rim" />
                    <div className="flex items-center justify-center gap-1.5">
                      <span
                        className={`truncate font-display leading-tight text-paper ${
                          tv ? "text-[clamp(1rem,2.1vh,1.45rem)]" : "text-base"
                        }`}
                      >
                        {player.name}
                      </span>
                      {index === 0 ? (
                        <span className="shrink-0 rounded-full bg-coral px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-paper">
                          ★ VIP
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="qp-stage-podium-shadow" />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Right: Sleek 3D-extruded QR Stand */}
      <div className="flex min-h-0 flex-col items-center justify-center">
        <div className="mb-2 text-center">
          <span className="inline-block rounded-full bg-yellow px-4 py-1 font-display text-sm tracking-wider text-ink qp-pill sm:text-base">
            SCAN WITH PHONE CAMERA
          </span>
        </div>
        <div className="min-h-0 w-full max-w-[360px] max-h-[440px]">
          <QrCard code={code} tv={tv} />
        </div>
      </div>
    </div>
  );
}

function RoundIntroStage({ round, tv }: { round: NonNullable<PublicRoom["round"]>; tv: boolean }) {
  return (
    <div className="rise flex flex-1 flex-col items-center justify-center text-center">
      <span className="rounded-full bg-ink px-6 py-1.5 font-display text-xl tracking-widest text-yellow qp-pill">
        {round.kicker} ROUND
      </span>
      <h2 className={`qp-title mt-4 leading-none text-paper ${tv ? "tv-hero" : "text-6xl sm:text-8xl"}`}>
        {round.title}!
      </h2>
      <div className="qp-card mt-6 max-w-3xl -rotate-1 rounded-3xl px-8 py-6">
        <p className={`font-display text-ink ${tv ? "text-4xl" : "text-2xl sm:text-3xl"}`}>{round.detail}</p>
        <p className={`mt-2 font-bold text-electric ${tv ? "text-2xl" : "text-base sm:text-lg"}`}>
          Sweep every vote for a JUST SAY IT! 2× point bonus!
        </p>
      </div>
    </div>
  );
}

function WritingStage({ players, tv }: { players: PublicPlayer[]; tv: boolean }) {
  const readyCount = players.filter((p) => p.ready).length;
  const crowded = players.length > 4;
  return (
    <div className="rise mx-auto flex min-h-0 w-full max-w-[92%] flex-1 flex-col justify-between py-1">
      <div className="shrink-0 text-center">
        <h2 className={`qp-title leading-none text-paper ${tv ? "text-[clamp(2rem,5.2vh,4.5rem)]" : "text-5xl sm:text-7xl"}`}>
          WRITE FOUR ANSWERS!
        </h2>
        <p className={`mt-1.5 inline-block rounded-full bg-ink px-5 py-1 font-display text-yellow qp-pill ${tv ? "text-[clamp(0.95rem,2.1vh,1.4rem)]" : "text-lg"}`}>
          {readyCount} of {players.length} locked in
        </p>
      </div>

      <ul
        className={`qp-podium-grid qp-podium-grid-writing ${crowded ? "qp-podium-grid-crowded" : "qp-podium-grid-open"} mt-2 grid min-h-0 flex-1 grid-cols-2 items-end gap-x-5 gap-y-2 pb-2 sm:grid-cols-4 ${
          crowded ? "grid-rows-2" : ""
        }`}
      >
        {players.map((player, index) => (
          <li key={player.id} className="qp-stage-podium">
            <div className="qp-stage-podium-avatar">
              <QuipAvatar
                seed={player.id}
                index={avatarIndexFor(player, index)}
                size={tv ? (crowded ? 56 : 82) : 60}
                mood={player.ready ? "hyped" : "idle"}
                className={player.ready ? "qp-avatar-bob" : ""}
              />
            </div>
            <div className={`qp-stage-podium-desk ${player.ready ? "is-ready" : ""}`}>
              <div className="qp-stage-podium-rim" />
              <p className={`truncate font-display leading-tight text-paper ${tv ? "text-[clamp(1rem,2.2vh,1.55rem)]" : "text-lg"}`}>
                {player.name}
              </p>
              <span
                className={`mt-1 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  player.ready ? "bg-yellow text-ink" : "bg-paper/15 text-paper/85"
                }`}
              >
                {player.ready ? (
                  <>
                    <Check className="size-3.5" aria-hidden /> LOCKED IN!
                  </>
                ) : (
                  "WRITING…"
                )}
              </span>
            </div>
            <div className="qp-stage-podium-shadow" />
          </li>
        ))}
      </ul>
    </div>
  );
}

function MatchupStage({
  phase,
  matchup,
  players,
  tv,
}: {
  phase: Extract<PublicPhase, { name: "vote" | "reveal" }>;
  matchup: PublicMatchup;
  players: PublicPlayer[];
  tv: boolean;
}) {
  const vh = useViewportHeight();
  const reveal = phase.name === "reveal";
  const aWins = reveal && matchup.votesA > matchup.votesB;
  const bWins = reveal && matchup.votesB > matchup.votesA;

  const findIdx = (name: string | null) => {
    if (!name) return undefined;
    const idx = players.findIndex((p) => p.name === name);
    return idx >= 0 ? idx : undefined;
  };

  return (
    <div className="rise mx-auto flex min-h-0 w-full max-w-[92%] flex-1 flex-col pb-1">
      {/* Top 3D-extruded Prompt Marquee Sign */}
      <div className="qp-card qp-card-3d qp-prompt-card relative mx-auto w-full max-w-6xl shrink-0 rounded-3xl px-6 py-3 text-center">
        <div className="flex items-center justify-between gap-2 text-xs font-bold tracking-widest text-electric sm:text-sm">
          <span>
            MATCHUP {phase.matchupIndex + 1} OF {phase.matchupTotal}
          </span>
          <span>
            {reveal
              ? matchup.unanimous
                ? "UNANIMOUS SWEEP!"
                : matchup.tie
                  ? "DEAD TIE!"
                  : "VOTES COUNTED!"
              : phase.name === "vote" && phase.votesOpen === false
                ? "HOST IS READING…"
                : `${matchup.votedCount} / ${matchup.voterTotal} VOTED`}
          </span>
        </div>
        {tv ? (
          <div className="qp-prompt-fit mt-1 flex items-center justify-center font-display leading-[1.06] text-ink">
            <FitText
              as="h2"
              text={matchup.prompt}
              maxPx={Math.min(132, Math.max(64, vh * 0.125))}
              minPx={30}
              className="w-full font-display leading-[1.06]"
            />
          </div>
        ) : (
          <h2 className="mt-1 font-display text-2xl leading-tight text-ink sm:text-4xl">{matchup.prompt}</h2>
        )}
      </div>

      {/* Head-to-Head 2D-on-3D Duel Cards Mounted Above 3D Contestant Podiums */}
      <div className="qp-duel-stage relative mt-2 grid min-h-0 flex-1 gap-6 md:grid-cols-2 md:gap-10 lg:gap-12">
        <AnswerCard
          side="A"
          text={matchup.aText}
          author={matchup.aName}
          authorIdx={findIdx(matchup.aName)}
          votes={matchup.votesA}
          voters={matchup.votersA ?? []}
          points={matchup.pointsA}
          players={players}
          reveal={reveal}
          winner={aWins}
          unanimousWin={aWins && matchup.unanimous}
          tilt="left"
          tv={tv}
        />

        {/* Center 3D-Extruded VS Medallion */}
        <div className="pointer-events-none absolute top-[42%] left-1/2 z-20 hidden -translate-x-1/2 -translate-y-1/2 md:block">
          <div className="qp-vs-medallion grid size-16 -rotate-6 place-items-center rounded-full bg-yellow font-display text-3xl text-ink">
            VS
          </div>
        </div>

        <AnswerCard
          side="B"
          text={matchup.bText}
          author={matchup.bName}
          authorIdx={findIdx(matchup.bName)}
          votes={matchup.votesB}
          voters={matchup.votersB ?? []}
          points={matchup.pointsB}
          players={players}
          reveal={reveal}
          winner={bWins}
          unanimousWin={bWins && matchup.unanimous}
          tilt="right"
          tv={tv}
        />
      </div>
    </div>
  );
}

function AnswerCard({
  side,
  text,
  author,
  authorIdx,
  votes,
  voters,
  points,
  players,
  reveal,
  winner,
  unanimousWin,
  tilt,
  tv,
}: {
  side: "A" | "B";
  text: string;
  author: string | null;
  authorIdx?: number;
  votes: number;
  voters: string[];
  points: number | null;
  players: PublicPlayer[];
  reveal: boolean;
  winner: boolean;
  unanimousWin: boolean;
  tilt: "left" | "right";
  tv: boolean;
}) {
  const vh = useViewportHeight();
  const cardRef = useRef<HTMLElement>(null);
  const authorRef = useRef<HTMLDivElement>(null);
  const pointsRef = useRef<HTMLSpanElement>(null);
  const [flight, setFlight] = useState<{ x0: number; y0: number; dx: number; dy: number } | null>(null);
  const [eaten, setEaten] = useState(0);
  const [chomping, setChomping] = useState(false);

  const earned = reveal ? (points ?? 0) : 0;
  const authorPlayer =
    reveal && author
      ? (authorIdx != null && players[authorIdx]?.name === author
          ? players[authorIdx]
          : players.find((p) => p.name === author)) ?? null
      : null;
  const finalScore = authorPlayer?.score ?? 0;
  const shownScore = Math.max(0, finalScore - earned + eaten);

  // Points fly from the answer's points badge into the author's avatar, which
  // chomps them up while the score counter ticks upward.
  useEffect(() => {
    if (!reveal) return;
    setEaten(0);
    setChomping(false);
    setFlight(null);
    if (earned <= 0) return;
    const timers: number[] = [];
    const steps = Math.max(1, Math.min(votes || 1, 8));
    const flyAt = unanimousWin ? 700 : 280;
    const flyMs = 850;
    timers.push(
      window.setTimeout(() => {
        const card = cardRef.current?.getBoundingClientRect();
        const from = pointsRef.current?.getBoundingClientRect();
        const to = authorRef.current?.getBoundingClientRect();
        if (card && from && to) {
          const x0 = from.left + from.width / 2 - card.left;
          const y0 = from.top + from.height / 2 - card.top;
          setFlight({
            x0,
            y0,
            dx: to.left + to.width / 2 - card.left - x0,
            dy: to.top + to.height / 2 - card.top - y0,
          });
        }
      }, flyAt),
    );
    timers.push(
      window.setTimeout(() => {
        setFlight(null);
        setChomping(true);
        playChomp();
        for (let i = 1; i <= steps; i += 1) {
          timers.push(
            window.setTimeout(() => {
              setEaten(Math.round((earned * i) / steps));
              playScoreTick(i);
              if (i % 2 === 0) playChomp();
            }, i * 110),
          );
        }
        timers.push(window.setTimeout(() => setChomping(false), steps * 110 + 350));
      }, flyAt + flyMs),
    );
    return () => {
      for (const t of timers) window.clearTimeout(t);
    };
  }, [reveal, earned, votes, unanimousWin, side]);

  return (
    <div className="flex min-h-0 flex-col">
      <article
        ref={cardRef}
        className={`qp-card relative flex min-h-0 flex-1 flex-col justify-between rounded-3xl p-4 sm:p-4 ${
          tilt === "left" ? "qp-duel-card-l md:pr-8 lg:pr-9" : "qp-duel-card-r md:pl-8 lg:pl-9"
        } ${winner ? "ring-6 ring-yellow" : ""}`}
      >
        {/* Top bar: Side badge + Author reveal */}
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-xl bg-ink px-3 py-1 font-display text-base text-yellow qp-pill">
            ANSWER {side}
          </span>

          {reveal && author ? (
            <div className={`qp-pop-in flex items-center gap-2 rounded-full bg-yellow py-0.5 pr-3 pl-1 text-ink qp-pill ${tv ? "absolute top-3 right-4 z-10" : ""}`}>
              <div ref={authorRef} className={`grid place-items-center ${chomping ? "qp-chomp" : ""}`}>
                <QuipAvatar
                  seed={author}
                  index={avatarIndexFor(authorPlayer ?? (authorIdx != null ? players[authorIdx] : null), authorIdx ?? 0)}
                  size={tv ? 34 : 36}
                  mood={chomping ? "chomp" : winner || earned > 0 ? "hyped" : "shocked"}
                />
              </div>
              <span className={`font-display ${tv ? "text-2xl" : "text-lg"}`}>{author}</span>
              {authorPlayer ? (
                <span
                  className={`ml-1 rounded-xl bg-ink px-2.5 py-0.5 font-display tabular-nums text-yellow qp-pill ${
                    tv ? "text-2xl" : "text-lg"
                  } ${chomping ? "qp-score-bump" : ""}`}
                  aria-label={`${author} score`}
                >
                  {shownScore}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Main Answer Text — huge, high-contrast, generously cleared from center VS badge */}
        <div className="qp-answer-fit my-auto flex min-h-0 flex-1 items-center justify-center py-1 text-center">
          {tv ? (
            <FitText
              text={text}
              maxPx={Math.min(150, Math.max(64, vh * 0.125))}
              minPx={28}
              className="qp-answer-text w-full font-display leading-[1.0] text-ink [overflow-wrap:anywhere]"
            />
          ) : (
            <p className="qp-answer-text font-display text-4xl leading-tight text-ink [overflow-wrap:anywhere] sm:text-6xl">{text}</p>
          )}
        </div>

        {/* Bottom Reveal: Who Voted For This + Points */}
        {reveal ? (
          <div className={`flex flex-wrap items-end justify-between gap-2 border-ink/15 ${tv ? "border-t-2 pt-1" : "border-t-3 pt-2.5"}`}>
            <div className={`flex min-w-0 flex-1 ${tv ? "flex-row flex-wrap items-center gap-x-2 gap-y-1" : "flex-col gap-1"}`}>
              <span className={`font-bold tracking-widest text-electric ${tv ? "text-sm" : "text-xs"}`}>
                {voters.length > 0 ? `${votes} VOTE${votes === 1 ? "" : "S"} FROM` : "NO VOTES"}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {voters.map((voterName, idx) => {
                  const pIdx = players.findIndex((p) => p.name === voterName);
                  return (
                    <span
                      key={`${voterName}-${idx}`}
                      className={`qp-pop-in inline-flex items-center gap-1.5 rounded-full bg-electric/15 py-0.5 pr-3 pl-1 font-bold text-ink qp-pill ${
                        tv ? "text-base" : "text-sm"
                      }`}
                      style={{ animationDelay: `${160 + idx * 140}ms` }}
                    >
                      <QuipAvatar
                        seed={voterName}
                        index={avatarIndexFor(pIdx >= 0 ? players[pIdx] : null, pIdx >= 0 ? pIdx : idx)}
                        size={tv ? 24 : 24}
                        mood="happy"
                      />
                      {voterName}
                    </span>
                  );
                })}
              </div>
            </div>

            <span
              ref={pointsRef}
              className={`qp-pop-in rounded-2xl px-3.5 py-1 font-display tabular-nums qp-pill ${
                winner ? "bg-green text-ink" : "bg-ink/10 text-ink"
              } ${tv ? "px-3 py-0 text-2xl" : "text-xl"}`}
            >
              +{points ?? 0}
            </span>
          </div>
        ) : (
          <div className={tv ? "h-0" : "h-4"} />
        )}

        {/* Flying points that get gobbled by the author */}
        {flight ? (
          <span
            className={`qp-points-fly pointer-events-none absolute z-40 rounded-2xl bg-green px-3 py-0.5 font-display text-ink qp-pill ${
              tv ? "text-4xl" : "text-2xl"
            }`}
            style={
              {
                left: flight.x0,
                top: flight.y0,
                "--dx": `${flight.dx}px`,
                "--dy": `${flight.dy}px`,
              } as CSSProperties
            }
          >
            +{earned}
          </span>
        ) : null}

        {/* Explosive Unanimous JUST SAY IT! Stamp */}
        {unanimousWin ? (
          <div className="qp-stamp-slam pointer-events-none absolute top-1/2 left-1/2 z-30 -translate-x-1/2 -translate-y-1/2">
            <div className="rounded-3xl border-4 border-ink bg-coral px-6 py-3 text-center shadow-[8px_8px_0_0_#0e172a]">
              <p className={`qp-title leading-none text-yellow whitespace-nowrap ${tv ? "text-6xl" : "text-4xl sm:text-5xl"}`}>
                JUST SAY IT!
              </p>
              <p className="mt-1 font-display text-lg tracking-wider text-paper">
                UNANIMOUS · 2× POINTS!
              </p>
            </div>
          </div>
        ) : null}
      </article>

      {/* 3D Contestant Duel Podium grounding each Answer Card onto the 3D Studio Stage */}
      <div className={`qp-duel-podium shrink-0 ${winner ? "is-winner" : ""}`} aria-hidden="true">
        <div className="qp-duel-podium-rim" />
        <div className="flex items-center justify-between gap-2">
          <span className="font-display text-sm tracking-widest uppercase opacity-90 sm:text-base">
            {reveal && author ? author : `PODIUM ${side}`}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 font-display text-xs tracking-wider ${
              winner ? "bg-ink text-yellow" : "bg-paper/15 text-yellow"
            }`}
          >
            {reveal ? (winner ? "★ WINNER" : `+${points ?? 0} PTS`) : "IN THE HOT SEAT"}
          </span>
        </div>
      </div>
    </div>
  );
}

function ScoreboardStage({ room, title, tv }: { room: PublicRoom; title: string; tv: boolean }) {
  const ranked = [...room.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const count = ranked.length;

  // 2–4 players: one centered row · 5–6: two rows of 3 · 7–8: two rows of 4
  const cols = count <= 4 ? Math.max(count, 1) : count <= 6 ? 3 : 4;
  const rows: PublicPlayer[][] =
    count <= 4 ? [ranked] : [ranked.slice(0, Math.ceil(count / 2)), ranked.slice(Math.ceil(count / 2))];

  return (
    <div className="rise flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-baseline justify-between gap-4">
        <h2 className={`qp-title leading-none text-paper ${tv ? "text-5xl" : "text-3xl sm:text-5xl"}`}>
          {title}
        </h2>
        <span className="rounded-full border-3 border-ink bg-paper px-4 py-1 font-display text-sm tracking-wider text-ink shadow-[3px_3px_0_0_#0e172a] sm:text-base">
          LEADERBOARD
        </span>
      </div>

      <div
        className={`qp-leader-board mt-2 min-h-0 flex-1 ${tv ? "" : "qp-leader-board-flow"}`}
        style={{ "--lb-cols": cols } as CSSProperties}
      >
        {rows.map((row, rowIndex) => (
          <div key={rowIndex} className="qp-leader-row">
            {row.map((player) => {
              const index = ranked.indexOf(player);
              const origIdx = room.players.findIndex((p) => p.id === player.id);
              const palette = avatarPaletteFor(player.id, avatarIndexFor(player, origIdx >= 0 ? origIdx : index));
              const isLeader = index === 0;
              const delta = player.roundDelta ?? 0;

              return (
                <article
                  key={player.id}
                  className={`qp-leader-card qp-pop-in ${isLeader ? "is-leader" : ""}`}
                  style={{ animationDelay: `${index * 85}ms`, backgroundColor: palette.body }}
                  aria-label={`#${index + 1} ${player.name}, ${player.score} points`}
                >
                  {/* Bottom comic shade strip */}
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[3cqh] opacity-55"
                    style={{ backgroundColor: palette.shade }}
                  />

                  {/* Top: rank badge (+ crown for #1) and round-gain pill */}
                  <div className="qp-leader-card-top">
                    <div className={`qp-leader-rank ${isLeader ? "is-leader" : ""}`}>
                      {isLeader ? <Crown className="fill-ink stroke-ink" aria-hidden /> : null}
                      <span>#{index + 1}</span>
                    </div>
                    {delta > 0 ? <span className="qp-leader-delta">+{delta}</span> : null}
                  </div>

                  {/* Middle: big QuipLasher avatar in a cream medallion + bold name */}
                  <div className="qp-leader-card-mid">
                    <div className="qp-leader-medal">
                      <QuipAvatar
                        seed={player.id}
                        index={avatarIndexFor(player, origIdx >= 0 ? origIdx : index)}
                        size={160}
                        mood={isLeader ? "winner" : "happy"}
                        className="qp-leader-avatar"
                      />
                    </div>
                    <span className="qp-leader-name">{player.name}</span>
                  </div>

                  {/* Bottom: huge dark score plate */}
                  <div className="qp-leader-score">
                    <span className={`qp-leader-score-num ${isLeader ? "text-yellow" : "text-paper"}`}>
                      {player.score.toLocaleString()}
                    </span>
                    <span className="qp-leader-score-pts">PTS</span>
                  </div>
                </article>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function RoundThreeStage({ tv }: { tv: boolean }) {
  return (
    <div className="rise flex flex-1 flex-col items-center justify-center text-center">
      <Sparkles className="size-16 text-yellow" aria-hidden />
      <h2 className={`qp-title mt-3 leading-none text-paper ${tv ? "tv-hero" : "text-5xl sm:text-8xl"}`}>
        ROUND 3 COMPLETE!
      </h2>
      <div className="qp-card mt-5 rounded-3xl px-8 py-5">
        <p className={`font-display text-ink ${tv ? "text-4xl" : "text-2xl"}`}>
          Drumroll please… the Final Podium is up next!
        </p>
      </div>
    </div>
  );
}

function FinaleStage({ room, tv }: { room: PublicRoom; tv: boolean }) {
  const ranked = [...room.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const champ = ranked[0];
  const champIdx = champ ? room.players.findIndex((p) => p.id === champ.id) : 0;

  return (
    <div className="rise flex min-h-0 flex-1 flex-col items-center justify-center gap-4">
      {champ ? (
        <div className="qp-card qp-pop-in flex flex-col items-center rounded-3xl bg-yellow px-8 py-5 text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-1 font-display text-sm tracking-widest text-yellow">
            <Crown className="size-4" aria-hidden /> JUST SAY IT CHAMPION!
          </span>
          <div className="mt-3 flex items-center gap-5">
            <QuipAvatar
              seed={champ.id}
              index={avatarIndexFor(champ, champIdx >= 0 ? champIdx : 0)}
              size={tv ? 116 : 88}
              mood="winner"
              className="qp-avatar-bob"
            />
            <div className="text-left">
              <p className={`qp-title leading-none text-paper ${tv ? "text-7xl" : "text-5xl sm:text-6xl"}`}>
                {champ.name}
              </p>
              <p className={`mt-1 font-display tabular-nums text-ink ${tv ? "text-4xl" : "text-2xl"}`}>
                {champ.score} POINTS
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {ranked.length > 1 ? (
        <ol className="grid w-full max-w-3xl gap-2 sm:grid-cols-2">
          {ranked.slice(1).map((player, idx) => {
            const origIdx = room.players.findIndex((p) => p.id === player.id);
            return (
              <li
                key={player.id}
                className="flex items-center justify-between rounded-2xl bg-paper px-4 py-2.5 text-ink qp-pill"
              >
                <span className="flex items-center gap-2.5">
                  <span className="font-display text-xl">#{idx + 2}</span>
                  <QuipAvatar seed={player.id} index={avatarIndexFor(player, origIdx >= 0 ? origIdx : idx + 1)} size={36} mood="happy" />
                  <span className="font-display text-xl">{player.name}</span>
                </span>
                <span className="font-display text-xl tabular-nums">{player.score}</span>
              </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
}

/* ===== HUD CONTROLS ===== */

function AudioToggleBtn({
  on,
  label,
  title,
  onClick,
  icon,
}: {
  on: boolean;
  label: string;
  title: string;
  onClick: () => void;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={on}
      className={`qp-pill flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-bold sm:text-sm ${
        on ? "bg-paper text-ink" : "bg-ink/70 text-paper/75"
      }`}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

function PersonaToggleBtn({ persona, onToggle }: { persona: HostPersona; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={() => {
        playUiClick();
        onToggle();
      }}
      title="Switch host style: Classic Schmitty-style vs Bombastic Rally Host"
      className="qp-pill flex h-10 items-center gap-1.5 rounded-xl bg-yellow px-3 text-xs font-bold text-ink sm:text-sm"
    >
      <Sparkles className="size-3.5" aria-hidden />
      <span>{persona === "classic" ? "Classic Host" : "Rally Host"}</span>
    </button>
  );
}

function TvModeButton({
  tvMode,
  fullscreen,
  onToggle,
  onFullscreen,
}: {
  tvMode: boolean;
  fullscreen: boolean;
  onToggle: () => void;
  onFullscreen: () => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={onToggle}
        title="Toggle TV Mode (F)"
        className={`qp-pill flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-bold sm:text-sm ${
          tvMode ? "bg-green text-ink" : "bg-paper text-ink"
        }`}
      >
        <Tv className="size-4" aria-hidden />
        <span>{tvMode ? "TV On" : "TV Mode"}</span>
      </button>
      {tvMode && !fullscreen ? (
        <button
          type="button"
          onClick={onFullscreen}
          title="Enter Fullscreen"
          className="qp-pill flex h-10 items-center rounded-xl bg-paper px-2.5 text-ink"
        >
          <Maximize2 className="size-4" aria-hidden />
        </button>
      ) : null}
      {tvMode && fullscreen ? (
        <button
          type="button"
          onClick={onToggle}
          title="Exit Fullscreen"
          className="qp-pill flex h-10 items-center rounded-xl bg-paper px-2.5 text-ink"
        >
          <Minimize2 className="size-4" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

function HostControls({
  tv,
  room,
  busy,
  resetArmed,
  onReset,
  onPrimary,
}: {
  tv: boolean;
  room: PublicRoom;
  busy: boolean;
  resetArmed: boolean;
  onReset: () => void;
  onPrimary: () => void;
}) {
  const label =
    room.phase.name === "lobby"
      ? "Start Game!"
      : room.phase.name === "final"
        ? "Play Again!"
        : room.phase.name === "writing"
          ? "Close Writing"
          : room.phase.name === "vote"
            ? "Reveal Votes!"
            : "Next →";

  const disabled = busy || (room.phase.name === "lobby" && room.players.length < 2);

  return (
    <div className="flex items-center gap-2.5">
      {room.phase.name !== "lobby" && room.phase.name !== "final" ? (
        <button
          type="button"
          onClick={onReset}
          className={`qp-btn rounded-2xl px-4 font-bold ${
            resetArmed ? "bg-coral text-paper" : "bg-paper text-ink"
          } ${tv ? "h-12 text-lg" : "h-11 text-sm"}`}
        >
          {resetArmed ? "Tap again to reset" : "Reset"}
        </button>
      ) : null}
      {room.phase.name !== "vote" ? (
        <button
          type="button"
          onClick={onPrimary}
          disabled={disabled}
          className={`qp-btn rounded-2xl bg-yellow font-display text-ink disabled:opacity-45 ${
            tv ? "h-14 px-8 text-3xl" : "h-12 px-6 text-2xl"
          }`}
        >
          {busy ? "…" : label}
        </button>
      ) : null}
    </div>
  );
}
