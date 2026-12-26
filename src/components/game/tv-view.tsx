import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, X } from "lucide-react";
import { usePhaseChime } from "@/components/game/use-chime";
import { ACCENT, TimerChip, Wordmark, endsAtOf, useServerNow } from "@/components/game/chrome";
import { QrCard } from "@/components/game/qr-card";
import { useRoom } from "@/components/game/use-room";
import { useHostVoice } from "@/components/game/use-host-voice";
import { useTvMode } from "@/components/game/use-tv-mode";
import { LIVE_ROUNDS } from "@/lib/game/content";
import type { PublicPhase, PublicPlayer, PublicRoom } from "@/lib/game/types";

export function TvScreen({ code, token }: { code: string; token: string | null }) {
  const as = token ? "host" : "audience";
  const roomApi = useRoom(code, as, token ?? "");
  const result = roomApi.result;
  const serverNow = result?.ok ? result.serverNow : Date.now();
  const now = useServerNow(serverNow, roomApi.receivedAt);
  const phaseName = result?.ok ? result.room.phase.name : null;
  usePhaseChime(phaseName);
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
  const { voiceOn, toggleVoice } = useHostVoice(room);
  const voiceToggleRef = useRef(toggleVoice);
  voiceToggleRef.current = toggleVoice;

  async function primary() {
    if (!token || !room || !you || you.role !== "host") return;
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
      <main className={`grid place-items-center bg-ink px-6 text-paper ${tvMode ? "tv-stage" : "min-h-dvh"}`}>
        <p className={`font-display ${tvMode ? "text-5xl" : "text-3xl"}`}>
          {roomApi.netError ?? "Opening the room…"}
        </p>
      </main>
    );
  }
  if (!result.ok || !room || !you) {
    return (
      <main
        className={`grid place-items-center bg-ink px-6 text-center text-paper ${tvMode ? "tv-stage" : "min-h-dvh"}`}
      >
        <div>
          <p className={`font-display ${tvMode ? "text-6xl" : "text-4xl"}`}>
            {result.ok ? "Still connecting" : result.message}
          </p>
          <Link to="/" className="mt-6 inline-block font-bold text-yellow">
            Back home
          </Link>
        </div>
      </main>
    );
  }

  const wash = room.phase.name !== "lobby" && room.phase.name !== "final";
  const shell = wash ? ACCENT[room.accent] : "bg-ink text-paper";
  const remaining = endsAtOf(room.phase);
  const clock = remaining == null ? null : Math.max(0, remaining - now);
  const host = you.role === "host";
  const showPlayers = room.phase.name !== "score" && room.phase.name !== "final";

  const hostControls = host ? (
    <HostControls
      tv={tvMode}
      room={room}
      busy={busy}
      resetArmed={resetArmed}
      onReset={() => {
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
    <div className="flex justify-end">
      <button
        type="button"
        onClick={() => void disable()}
        className="h-12 rounded-2xl bg-paper px-4 font-bold text-ink press"
      >
        Exit TV Mode
      </button>
    </div>
  ) : null;

  const stage = (
    <>
      <header className="flex items-center justify-between gap-4">
        {wash ? <Wordmark tv={tvMode} /> : <Wordmark ink tv={tvMode} />}
        <div className="flex items-center gap-3">
          {room.round ? (
            <p className={`font-display ${tvMode ? "text-4xl" : "text-xl sm:text-2xl"}`}>{room.round.title}</p>
          ) : (
            <p
              className={`font-bold tracking-widest ${
                room.phase.name === "lobby" ? "text-yellow" : ""
              } ${tvMode ? "text-2xl" : "text-sm"}`}
            >
              {room.phase.name === "round3" ? "ROUND 3" : room.phase.name === "final" ? "FINAL" : "LOBBY"}
            </p>
          )}
          <TimerChip ms={clock} tv={tvMode} />
          <HostVoiceButton voiceOn={voiceOn} tv={tvMode} wash={wash} onToggle={toggleVoice} />
          <TvModeButton
            tvMode={tvMode}
            fullscreen={fullscreen}
            wash={wash}
            onToggle={() => void toggle()}
            onFullscreen={() => void enable()}
          />
        </div>
      </header>

      {you.hostMismatch ? (
        <p className={`rounded-2xl bg-paper font-bold text-ink ${tvMode ? "mt-3 px-5 py-3 text-xl" : "mt-4 px-4 py-3"}`}>
          Watching only. Host buttons stay on the screen that opened the room.
        </p>
      ) : null}

      <section className={`flex min-h-0 flex-1 flex-col ${tvMode ? "mt-4" : "mt-4"}`}>
        {room.phase.name === "lobby" ? <Lobby code={code} tv={tvMode} /> : null}
        {room.phase.name === "intro" && room.round ? (
          <div className="rise flex flex-1 flex-col justify-center">
            <p className={`font-display leading-none ${tvMode ? "tv-hero" : "text-6xl sm:text-8xl"}`}>
              {room.round.title}
            </p>
            <p className={`mt-5 max-w-5xl font-bold ${tvMode ? "text-5xl" : "text-2xl"}`}>{room.round.detail}</p>
          </div>
        ) : null}
        {room.phase.name === "writing" && room.round ? (
          <div className="flex flex-1 flex-col justify-center">
            <p className={`font-display leading-none ${tvMode ? "tv-hero" : "text-5xl sm:text-7xl"}`}>Write four.</p>
            <p className={`mt-5 max-w-5xl font-bold ${tvMode ? "text-5xl" : "text-xl"}`}>
              Every phone has its own prompts. {room.players.filter((player) => player.ready).length} of{" "}
              {room.players.length} locked in.
            </p>
          </div>
        ) : null}
        {(room.phase.name === "vote" || room.phase.name === "reveal") && room.matchup ? (
          <Showdown room={room} tv={tvMode} />
        ) : null}
        {room.phase.name === "score" && room.round ? (
          <Scoreboard room={room} title={`End of ${room.round.title}`} tv={tvMode} />
        ) : null}
        {room.phase.name === "round3" ? <RoundThree tv={tvMode} /> : null}
        {room.phase.name === "final" ? <Scoreboard room={room} title="Final" podium tv={tvMode} /> : null}
      </section>

      {showPlayers ? (
        <PlayerRow
          players={room.players}
          lobby={room.phase.name === "lobby"}
          host={host}
          tv={tvMode}
          onKick={(playerId) => {
            if (!token) return;
            void roomApi.run({ type: "kick", code, token, playerId });
          }}
        />
      ) : null}

      {note ? <p className={`mt-2 font-bold ${tvMode ? "text-xl" : ""}`}>{note}</p> : null}
      {roomApi.netError ? <p className={`mt-2 font-bold ${tvMode ? "text-xl" : ""}`}>{roomApi.netError}</p> : null}
    </>
  );

  if (tvMode) {
    return (
      <main className={`tv-stage relative ${shell}`}>
        <div className="stage-grid pointer-events-none absolute inset-0 opacity-20" />
        <div className="tv-overscan relative flex h-full flex-col">
          {stage}
          {hostControls ? <div className="mt-4 shrink-0">{hostControls}</div> : null}
        </div>
      </main>
    );
  }

  return (
    <main className={`relative min-h-dvh ${shell}`}>
      <div className="stage-grid pointer-events-none absolute inset-0 opacity-20" />
      <div className="relative mx-auto flex min-h-dvh max-w-6xl flex-col px-4 py-4 pb-28 sm:px-8">
        {stage}
      </div>
      {host ? <div className="safe-bottom fixed inset-x-0 bottom-0 px-4 pb-4">{hostControls}</div> : null}
    </main>
  );
}

function HostVoiceButton({
  voiceOn,
  tv,
  wash,
  onToggle,
}: {
  voiceOn: boolean;
  tv: boolean;
  wash: boolean;
  onToggle: () => void;
}) {
  const tone = wash ? "bg-paper text-ink" : "bg-yellow text-on-yellow";
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={voiceOn}
      aria-label={voiceOn ? "Host Voice ON" : "Host Voice OFF"}
      className={`rounded-2xl font-bold press ${tone} ${tv ? "h-12 px-4 text-lg" : "h-11 px-3 text-sm"}`}
    >
      {tv ? (voiceOn ? "Voice" : "Muted") : voiceOn ? "Host Voice ON" : "Host Voice OFF"}
    </button>
  );
}

function TvModeButton({
  tvMode,
  fullscreen,
  wash,
  onToggle,
  onFullscreen,
}: {
  tvMode: boolean;
  fullscreen: boolean;
  wash: boolean;
  onToggle: () => void;
  onFullscreen: () => void;
}) {
  const tone = wash ? "bg-paper text-ink" : "bg-yellow text-on-yellow";
  if (tvMode && !fullscreen) {
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onFullscreen}
          className={`rounded-2xl font-bold press ${tone} ${tvMode ? "h-12 px-4 text-lg" : "h-11 px-3 text-sm"}`}
        >
          Fullscreen
        </button>
        <button
          type="button"
          onClick={onToggle}
          aria-pressed="true"
          className={`rounded-2xl bg-ink font-bold text-paper press-yellow ${tvMode ? "h-12 px-4 text-lg" : "h-11 px-3 text-sm"}`}
        >
          Exit TV Mode
        </button>
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={tvMode}
      className={`rounded-2xl font-bold ${tvMode ? "h-12 bg-ink px-4 text-lg text-paper press-yellow" : `h-11 px-3 text-sm ${tone} press`}`}
    >
      {tvMode ? "Exit TV Mode" : "TV Mode"}
    </button>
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
  return (
    <div className={`mx-auto flex w-full items-center gap-3 ${tv ? "" : "max-w-6xl"}`}>
      {room.phase.name !== "lobby" && room.phase.name !== "final" ? (
        <button type="button" onClick={onReset} className="h-14 rounded-2xl bg-paper px-4 font-bold text-ink press">
          {resetArmed ? "Reset room?" : "Reset"}
        </button>
      ) : null}
      <button
        type="button"
        disabled={busy || (room.phase.name === "lobby" && room.players.length < 2)}
        onClick={onPrimary}
        className={`h-14 flex-1 rounded-2xl bg-ink font-display text-paper press-yellow disabled:opacity-40 ${
          tv ? "text-3xl" : "text-2xl"
        }`}
      >
        {hostLabel(room.phase, room.players.length)}
      </button>
    </div>
  );
}

function hostLabel(phase: PublicPhase, count: number) {
  switch (phase.name) {
    case "lobby":
      return count >= 2 ? "Start the game" : "Need 2 phones";
    case "intro":
      return "Skip intro";
    case "writing":
      return "Lock answers";
    case "vote":
      return "Close voting";
    case "reveal":
      return "Next";
    case "score":
      return "Continue";
    case "round3":
      return "Show the podium";
    case "final":
      return "Play again";
  }
}

function Lobby({ code, tv }: { code: string; tv: boolean }) {
  if (tv) {
    return (
      <div className="grid min-h-0 flex-1 grid-cols-[1.15fr_0.85fr] items-stretch gap-8">
        <div className="flex min-h-0 flex-col">
          <p className="text-2xl font-bold tracking-widest text-yellow">JOIN AT THE CODE</p>
          <div className="mt-4 grid grid-cols-4 gap-4">
            {code.split("").map((letter, index) => (
              <div
                key={`${letter}${index}`}
                className="tv-code grid place-items-center rounded-3xl bg-yellow font-display text-on-yellow"
              >
                {letter}
              </div>
            ))}
          </div>
          <p className="mt-5 max-w-2xl text-2xl font-bold text-paper/80">
            Four answers a player. Yellow, then green, then purple. 100, 200, then 300 a vote.
          </p>
          <ol className="mt-5 grid grid-cols-3 gap-3">
            {LIVE_ROUNDS.map((round) => (
              <li key={round.title} className={`rounded-2xl px-4 py-4 ${ACCENT[round.accent]}`}>
                <p className="font-display text-3xl leading-none">{round.title}</p>
                <p className="mt-2 text-lg font-bold">{round.detail}</p>
              </li>
            ))}
          </ol>
        </div>
        <QrCard code={code} tv />
      </div>
    );
  }

  return (
    <div className="grid flex-1 items-start gap-6 lg:grid-cols-[1.2fr_0.8fr]">
      <div>
        <p className="text-sm font-bold tracking-widest text-yellow">JOIN AT THE CODE</p>
        <div className="mt-3 grid grid-cols-4 gap-2 sm:gap-3">
          {code.split("").map((letter, index) => (
            <div
              key={`${letter}${index}`}
              className="grid h-20 place-items-center rounded-2xl bg-yellow font-display text-5xl text-on-yellow sm:h-28 sm:text-7xl"
            >
              {letter}
            </div>
          ))}
        </div>
        <p className="mt-4 max-w-md text-lg font-bold text-paper/80">
          Four answers a player. Yellow, then green, then purple. 100, 200, then 300 a vote.
        </p>
        <ol className="mt-4 grid gap-2 sm:grid-cols-3">
          {LIVE_ROUNDS.map((round) => (
            <li key={round.title} className={`rounded-2xl px-3 py-3 ${ACCENT[round.accent]}`}>
              <p className="font-display text-lg leading-none">{round.title}</p>
              <p className="mt-1 text-xs font-bold">{round.detail}</p>
            </li>
          ))}
        </ol>
      </div>
      <QrCard code={code} />
    </div>
  );
}

function Showdown({ room, tv }: { room: PublicRoom; tv: boolean }) {
  const matchup = room.matchup;
  const phase = room.phase;
  if (!matchup || (phase.name !== "vote" && phase.name !== "reveal")) return null;
  const total = Math.max(matchup.voterTotal, 1);
  return (
    <div className="rise flex min-h-0 flex-1 flex-col">
      <p className={`font-bold tracking-widest ${tv ? "text-2xl" : "text-sm"}`}>
        {phase.matchupIndex + 1} / {phase.matchupTotal}
      </p>
      <h2 className={`mt-2 max-w-6xl font-display leading-none ${tv ? "tv-prompt" : "text-3xl sm:text-6xl"}`}>
        {matchup.prompt}
      </h2>
      {phase.name === "reveal" && matchup.unanimous ? (
        tv ? (
          <div className="mt-3 w-fit -rotate-3 rounded-3xl bg-ink px-5 py-2 text-paper press-yellow">
            <p className="font-display text-4xl leading-none sm:text-5xl">JUST SAY IT</p>
            <p className="mt-1 text-lg font-bold tracking-widest">DOUBLED</p>
          </div>
        ) : (
          <p className="mt-3 inline-flex w-fit rounded-full bg-ink px-4 py-2 font-display text-xl text-paper">
            JUST SAY IT — doubled
          </p>
        )
      ) : null}
      {phase.name === "reveal" && matchup.tie ? (
        <p className={`mt-3 font-display ${tv ? "text-4xl" : "text-2xl"}`}>Split. Both keep the votes.</p>
      ) : null}
      <div className={`mt-4 grid min-h-0 flex-1 gap-4 ${tv ? "grid-cols-2" : "md:grid-cols-2"}`}>
        <AnswerCard
          tv={tv}
          label="A"
          text={matchup.aText}
          name={matchup.aName}
          points={matchup.pointsA}
          votes={matchup.votesA}
          total={total}
          lead={phase.name === "reveal" && matchup.pointsA != null && matchup.pointsB != null && matchup.pointsA > matchup.pointsB}
        />
        <AnswerCard
          tv={tv}
          label="B"
          text={matchup.bText}
          name={matchup.bName}
          points={matchup.pointsB}
          votes={matchup.votesB}
          total={total}
          lead={phase.name === "reveal" && matchup.pointsA != null && matchup.pointsB != null && matchup.pointsB > matchup.pointsA}
        />
      </div>
    </div>
  );
}

function AnswerCard({
  label,
  text,
  name,
  points,
  votes,
  total,
  lead,
  tv,
}: {
  label: string;
  text: string;
  name: string | null;
  points: number | null;
  votes: number;
  total: number;
  lead: boolean;
  tv: boolean;
}) {
  const width = Math.round((votes / total) * 100);
  return (
    <article
      className={`flex min-h-0 flex-col rounded-3xl bg-paper text-ink press ${tv ? "p-6" : "p-4 sm:p-5"} ${
        lead ? "ring-4 ring-ink" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <p className={`font-display ${tv ? "text-6xl" : "text-3xl"}`}>{label}</p>
        {name ? <p className={`font-bold ${tv ? "text-4xl" : "text-lg"}`}>{name}</p> : null}
      </div>
      <p
        className={`font-bold leading-snug ${
          tv ? "tv-answer mt-3 flex flex-1 items-center" : "mt-3 text-2xl sm:text-4xl"
        }`}
      >
        {text}
      </p>
      <div className={`overflow-hidden rounded-full bg-ink/10 ${tv ? "mt-4 h-4" : "mt-4 h-2"}`}>
        <div className="h-full bg-ink" style={{ width: `${width}%` }} />
      </div>
      {points != null ? (
        <p className={`mt-3 font-display tabular-nums ${tv ? "text-5xl" : "text-3xl"}`}>+{points}</p>
      ) : null}
    </article>
  );
}

function Scoreboard({
  room,
  title,
  podium = false,
  tv,
}: {
  room: PublicRoom;
  title: string;
  podium?: boolean;
  tv: boolean;
}) {
  const ranked = [...room.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const dense = tv && ranked.length > 4;
  return (
    <div className="rise flex min-h-0 flex-1 flex-col">
      <h2 className={`font-display leading-none ${tv ? "text-7xl" : "text-5xl sm:text-7xl"}`}>{title}</h2>
      <ol className={`mt-5 grid min-h-0 gap-3 ${tv ? "flex-1 content-start" : ""}`}>
        {ranked.map((player, index) => (
          <li
            key={player.id}
            className={`flex items-center justify-between rounded-2xl ${
              tv ? (dense ? "px-6 py-3" : "px-8 py-5") : "px-4 py-3"
            } ${podium && index === 0 ? "bg-yellow text-on-yellow" : "bg-paper text-ink"}`}
          >
            <span
              className={`font-display ${
                tv ? (dense ? "text-3xl" : podium && index === 0 ? "text-6xl" : "text-5xl") : "text-2xl"
              }`}
            >
              {index + 1} {player.name}
            </span>
            <span
              className={`font-display tabular-nums ${
                tv ? (dense ? "text-3xl" : podium && index === 0 ? "text-6xl" : "text-5xl") : "text-2xl"
              }`}
            >
              {player.score}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function RoundThree({ tv }: { tv: boolean }) {
  return (
    <div className="rise flex flex-1 flex-col justify-center">
      <p className={`font-bold tracking-widest ${tv ? "text-2xl" : "text-sm"}`}>ROUND 3</p>
      <h2 className={`mt-2 font-display leading-none ${tv ? "tv-hero" : "text-5xl sm:text-8xl"}`}>Purple.</h2>
      <p className={`mt-5 max-w-5xl font-bold ${tv ? "text-5xl" : "text-xl sm:text-2xl"}`}>
        The purple round is finished. The podium is next.
      </p>
    </div>
  );
}

function PlayerRow({
  players,
  lobby,
  host,
  tv,
  onKick,
}: {
  players: PublicPlayer[];
  lobby: boolean;
  host: boolean;
  tv: boolean;
  onKick: (id: string) => void;
}) {
  if (players.length === 0) {
    return <p className={`font-bold opacity-80 ${tv ? "mt-4 text-2xl" : "mt-6"}`}>Waiting for phones.</p>;
  }
  return (
    <ul className={`flex flex-wrap gap-2 ${tv ? "mt-4" : "mt-4"}`}>
      {players.map((player) => (
        <li
          key={player.id}
          className={`flex items-center gap-2 rounded-full bg-paper font-bold text-ink ${
            tv ? "py-3 pr-4 pl-5 text-3xl" : "py-2 pr-2 pl-3"
          } ${player.connected ? "" : "opacity-50"}`}
        >
          {player.ready ? (
            <Check className={tv ? "size-6" : "size-4"} aria-hidden />
          ) : (
            <span className={`rounded-full bg-ink/30 ${tv ? "size-3" : "size-2"}`} />
          )}
          <span>{player.name}</span>
          <span className="tabular-nums">{player.score}</span>
          {host && lobby ? (
            <button
              type="button"
              aria-label={`Remove ${player.name}`}
              onClick={() => onKick(player.id)}
              className={`grid place-items-center rounded-full bg-ink text-paper ${tv ? "size-10" : "size-8"}`}
            >
              <X className={tv ? "size-5" : "size-4"} />
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
