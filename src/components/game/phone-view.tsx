import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, ChevronLeft, ChevronRight, LifeBuoy, Send, Trophy } from "lucide-react";
import { ACCENT, TimerChip, Wordmark, endsAtOf, useServerNow } from "@/components/game/chrome";
import { FitText } from "@/components/game/fit-text";
import { StudioStage, type StudioTheme } from "@/components/game/studio-stage";
import { usePhaseChime } from "@/components/game/use-chime";
import { useRoom } from "@/components/game/use-room";
import { AVATAR_COUNT, QuipAvatar, avatarIndexFor } from "@/lib/game/avatars";
import { ANSWER_MAX, MATURE_SAFETY_QUIPS, SAFETY_QUIPS, answerLength, cleanName, limitAnswerInput } from "@/lib/game/content";
import { playUiClick, primeAudio } from "@/lib/game/sfx";
import { nameKey, newToken, playerKey } from "@/lib/game/session";
import type { PublicRoom, YouView } from "@/lib/game/types";

function CharacterPicker({
  value,
  onPick,
  disabled = false,
  size = 44,
}: {
  value: number | null;
  onPick: (index: number) => void;
  disabled?: boolean;
  size?: number;
}) {
  return (
    <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Pick your character">
      {Array.from({ length: AVATAR_COUNT }, (_, index) => {
        const selected = index === value;
        return (
          <button
            key={index}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`Character ${index + 1}`}
            disabled={disabled}
            onClick={() => {
              playUiClick();
              onPick(index);
            }}
            className={`flex items-center justify-center rounded-2xl border-3 border-ink p-1.5 transition ${
              selected ? "bg-yellow shadow-[3px_3px_0_0_#0e172a]" : "bg-paper/80"
            }`}
          >
            <QuipAvatar seed={`pick-${index}`} index={index} size={size} mood={selected ? "hyped" : "happy"} />
          </button>
        );
      })}
    </div>
  );
}

export function PhoneScreen({ code }: { code: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("");
  // null = no pick yet; the game then assigns the automatic character by join order.
  const [avatarPick, setAvatarPick] = useState<number | null>(null);
  const [joinError, setJoinError] = useState("");
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    setToken(localStorage.getItem(playerKey(code)));
    setName(localStorage.getItem(nameKey()) ?? "");
    setReady(true);
  }, [code]);

  const roomApi = useRoom(code, ready && token ? "player" : null, token ?? "");
  const result = roomApi.result;

  useEffect(() => {
    if (result && !result.ok && result.rejoin) {
      localStorage.removeItem(playerKey(code));
      setToken(null);
      setJoinError(result.message);
    }
  }, [code, result]);

  if (!ready) {
    return <Shell>Getting your phone ready…</Shell>;
  }

  if (!token) {
    return (
      <JoinForm
        code={code}
        name={name}
        setName={setName}
        error={joinError}
        joining={joining}
        avatar={avatarPick}
        setAvatar={setAvatarPick}
        onJoin={async () => {
          primeAudio();
          playUiClick();
          const cleaned = cleanName(name);
          if (!cleaned) {
            setJoinError("Use letters or numbers, up to 14 characters.");
            return;
          }
          setJoining(true);
          setJoinError("");
          const next = newToken();
          const res = await roomApi.run({ type: "join", code, token: next, name: cleaned, ...(avatarPick !== null ? { avatar: avatarPick } : {}) });
          setJoining(false);
          if (!res.ok) {
            setJoinError(res.message);
            return;
          }
          localStorage.setItem(playerKey(code), next);
          localStorage.setItem(nameKey(), cleaned);
          setToken(next);
          roomApi.adopt(res);
        }}
      />
    );
  }

  if (!result) {
    return <Shell>{roomApi.netError ?? "Joining the room…"}</Shell>;
  }
  if (!result.ok) {
    return <Shell>{result.message}</Shell>;
  }

  return (
    <Controller
      code={code}
      token={token}
      room={result.room}
      you={result.you}
      serverNow={result.serverNow}
      receivedAt={roomApi.receivedAt}
      netError={roomApi.netError}
      run={roomApi.run}
    />
  );
}

function Shell({ children }: { children: string }) {
  return (
    <main className="qp-studio qp-studio-blue has-studio-3d grid min-h-dvh place-items-center px-6 text-center">
      <StudioStage theme="blue" variant="phone" />
      <div className="qp-card rounded-3xl px-7 py-6">
        <p className="font-display text-3xl text-ink">{children}</p>
      </div>
    </main>
  );
}

function JoinForm({
  code,
  name,
  setName,
  error,
  joining,
  avatar,
  setAvatar,
  onJoin,
}: {
  code: string;
  name: string;
  setName: (value: string) => void;
  error: string;
  joining: boolean;
  avatar: number | null;
  setAvatar: (value: number) => void;
  onJoin: () => void;
}) {
  return (
    <main className="qp-studio qp-studio-blue has-studio-3d safe-top safe-bottom min-h-dvh px-4 py-6">
      <StudioStage theme="blue" variant="phone" />
      <div className="mx-auto flex min-h-[calc(100dvh-3rem)] w-full max-w-md flex-col">
        <div className="flex items-center justify-between">
          <Wordmark />
          <span className="rounded-xl bg-yellow px-3 py-1 font-display text-lg tracking-widest text-ink qp-pill">
            {code}
          </span>
        </div>

        <div className="qp-card mt-6 flex flex-1 flex-col rounded-3xl p-5">
          <div className="flex items-center gap-3">
            <QuipAvatar
              seed={avatar !== null ? `pick-${avatar}` : name.trim() || code}
              index={avatar ?? undefined}
              size={64}
              mood="happy"
              className="qp-avatar-bob"
            />
            <div>
              <p className="text-xs font-bold tracking-widest text-electric">JOINING ROOM {code}</p>
              <h1 className="font-display text-3xl leading-none text-ink">Who's playing?</h1>
            </div>
          </div>

          <form
            className="mt-5 flex flex-1 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              onJoin();
            }}
          >
            <label className="text-sm font-bold text-ink/70" htmlFor="player-name">
              Your stage name
            </label>
            <input
              id="player-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="nickname"
              autoCapitalize="words"
              maxLength={14}
              placeholder="e.g. Jake"
              className="mt-2 h-14 rounded-2xl border-3 border-ink bg-ink/5 px-4 text-xl font-bold text-ink outline-none focus:bg-yellow/15"
            />
            <p className="mt-4 text-sm font-bold text-ink/70">Pick your character</p>
            <div className="mt-2">
              <CharacterPicker value={avatar} onPick={setAvatar} />
            </div>
            {error ? <p className="mt-3 font-bold text-coral">{error}</p> : null}
            <button
              type="submit"
              disabled={joining}
              className="qp-btn mt-auto h-14 rounded-2xl bg-yellow font-display text-2xl text-ink disabled:opacity-50"
            >
              {joining ? "Joining…" : "I'm in!"}
            </button>
          </form>
        </div>

        <Link to="/" className="mt-4 text-center text-sm font-bold text-paper/85 underline underline-offset-4">
          Wrong room? Back home
        </Link>
      </div>
    </main>
  );
}

function Controller({
  code,
  token,
  room,
  you,
  serverNow,
  receivedAt,
  netError,
  run,
}: {
  code: string;
  token: string;
  room: PublicRoom;
  you: YouView;
  serverNow: number;
  receivedAt: number;
  netError: string | null;
  run: ReturnType<typeof useRoom>["run"];
}) {
  const now = useServerNow(serverNow, receivedAt);
  const clock = (() => {
    const ends = endsAtOf(room.phase);
    // Voting clock hasn't started while the host is still reading the answers.
    if (room.phase.name === "vote" && room.phase.votesOpen === false) return null;
    return ends == null ? null : Math.max(0, ends - now);
  })();
  usePhaseChime(room.phase.name);

  const meIndex = room.players.findIndex((p) => p.id === you.playerId);
  const isVip = meIndex === 0 && you.playerId != null;
  const me = meIndex >= 0 ? room.players[meIndex] : null;
  const isNeutral = room.phase.name === "lobby" || room.phase.name === "final";
  const phoneTheme: StudioTheme = isNeutral ? "blue" : room.accent;
  const studioClass = `${isNeutral ? "qp-studio qp-studio-blue" : ACCENT[room.accent]} has-studio-3d`;
  const fitScreen = room.phase.name === "writing" || room.phase.name === "vote" || room.phase.name === "reveal";

  return (
    <main className={`${fitScreen ? "qp-phone-fit safe-top safe-bottom" : "safe-top safe-bottom min-h-dvh"} ${studioClass}`}>
      <StudioStage theme={phoneTheme} variant="phone" phase={room.phase.name} />
      <div className={`mx-auto flex w-full max-w-md flex-col ${fitScreen ? "h-full min-h-0 px-3 pt-1 pb-1" : "min-h-dvh px-4 py-4"}`}>
        <header className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {me ? (
              <div className="flex items-center gap-1.5 rounded-full bg-paper py-1 pr-3 pl-1.5 text-ink qp-pill">
                <QuipAvatar seed={me.id} index={avatarIndexFor(me, meIndex)} size={30} mood="happy" />
                <span className="max-w-[7.5rem] truncate text-sm font-bold">{me.name}</span>
                {meIndex === 0 ? <VipBadge /> : null}
              </div>
            ) : (
              <Wordmark />
            )}
          </div>
          <TimerChip ms={clock} />
        </header>

        <div className={`${fitScreen ? "mt-1.5 min-h-0" : "mt-4"} flex flex-1 flex-col`}>
          {room.phase.name === "lobby" ? (
            <Waiting room={room} myId={you.playerId} code={code} token={token} run={run} />
          ) : null}
          {room.phase.name === "intro" && room.round ? (
            <div className="rise flex flex-1 flex-col justify-center">
              <div className="qp-card rounded-3xl p-6 text-center">
                <p className="mt-1 font-display text-5xl leading-none text-ink">{room.round.title}</p>
                <p className="mt-3 text-lg font-bold text-ink/80">{room.round.detail}</p>
                <p className="mt-3 rounded-2xl bg-yellow px-4 py-2 text-sm font-bold text-ink qp-pill">
                  {room.phase.roundIndex >= 2
                    ? `${room.players.length} prompts about the players are about to hit your phone!`
                    : "Four prompts are about to hit your phone!"}
                </p>
              </div>
            </div>
          ) : null}
          {room.phase.name === "writing" ? (
            <Writer code={code} token={token} you={you} run={run} mature={room.mature} />
          ) : null}
          {(room.phase.name === "vote" || room.phase.name === "reveal") && room.matchup ? (
            <VotePad code={code} token={token} room={room} you={you} run={run} />
          ) : null}
          {room.phase.name === "score" ? <Rank room={room} you={you} title="Scoreboard" /> : null}
          {room.phase.name === "round3" ? (
            <div className="rise flex flex-1 flex-col justify-center">
              <div className="qp-card rounded-3xl p-6 text-center">
                <p className="font-display text-4xl leading-none text-ink">Round 3 is done!</p>
                <p className="mt-3 text-lg font-bold text-ink/80">
                  Eyes on the big screen — the podium is next!
                </p>
              </div>
            </div>
          ) : null}
          {room.phase.name === "final" ? <Rank room={room} you={you} title="Final Results" big /> : null}
        </div>
        {isVip && room.phase.name !== "lobby" ? (
          <VipShowControls code={code} token={token} room={room} run={run} compact={fitScreen} />
        ) : null}
        {netError ? (
          <p className="mt-3 rounded-2xl bg-coral px-3 py-2 text-center text-sm font-bold text-paper qp-pill">
            {netError}
          </p>
        ) : null}
      </div>
    </main>
  );
}

function VipBadge() {
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-coral px-2 py-0.5 text-[11px] font-bold tracking-wider text-paper qp-pill">
      ★ VIP
    </span>
  );
}

function Waiting({
  room,
  myId,
  code,
  token,
  run,
}: {
  room: PublicRoom;
  myId: string | null;
  code: string;
  token: string;
  run: ReturnType<typeof useRoom>["run"];
}) {
  const isVip = myId != null && room.players[0]?.id === myId;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const missing = Math.max(0, 2 - room.players.length);
  const canStart = isVip && missing === 0 && !busy;
  const myIndex = room.players.findIndex((player) => player.id === myId);
  const myAvatar = myIndex >= 0 ? avatarIndexFor(room.players[myIndex], myIndex) : null;

  async function pickAvatar(avatar: number) {
    const res = await run({ type: "avatar", code, token, avatar });
    if (!res.ok) setNote(res.message);
  }

  async function start() {
    if (!canStart) return;
    primeAudio();
    playUiClick();
    setBusy(true);
    setNote("");
    const res = await run({ type: "start", code, token });
    if (!res.ok) setNote(res.message);
    setBusy(false);
  }

  return (
    <div className="rise flex flex-1 flex-col">
      <div className="qp-card rounded-3xl p-5 text-center">
        <p className="font-display text-4xl leading-none text-ink">You're in!</p>
        {isVip ? (
          <p className="mt-2 text-base font-bold text-ink/70">
            <span className="mr-1 inline-flex align-middle"><VipBadge /></span>
            You're the VIP — you can start the game!
          </p>
        ) : (
          <p className="mt-2 text-base font-bold text-ink/70">
            Watch the TV. The VIP or the host starts once everyone's here.
          </p>
        )}
      </div>
      {myAvatar !== null ? (
        <div className="qp-card mt-3 rounded-3xl p-3">
          <p className="mb-2 text-xs font-bold tracking-widest text-electric">YOUR CHARACTER · TAP TO CHANGE</p>
          <CharacterPicker value={myAvatar} onPick={(avatar) => void pickAvatar(avatar)} size={38} />
        </div>
      ) : null}
      <div className="qp-card mt-3 rounded-3xl p-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold tracking-widest text-electric">MATURE MODE</p>
            <p className="text-sm font-bold text-ink/70">
              {room.mature ? "On — edgier adult prompts" : "Off — irreverent, not too wild"}
            </p>
          </div>
          {isVip ? (
            <button
              type="button"
              role="switch"
              aria-checked={room.mature}
              onClick={() => {
                playUiClick();
                void run({ type: "mature", code, token, mature: !room.mature }).then((res) => {
                  if (!res.ok) setNote(res.message);
                });
              }}
              className={`qp-btn h-11 min-w-20 rounded-2xl px-4 font-display text-xl ${room.mature ? "bg-coral text-paper" : "bg-paper text-ink"}`}
            >
              {room.mature ? "ON" : "OFF"}
            </button>
          ) : (
            <span className={`rounded-2xl px-3 py-1 font-display text-lg ${room.mature ? "bg-coral text-paper" : "bg-paper text-ink"}`}>
              {room.mature ? "ON" : "OFF"}
            </span>
          )}
        </div>
      </div>
      <ul className="mt-4 grid gap-2.5">
        {room.players.map((player, index) => (
          <li
            key={player.id}
            className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 font-bold qp-pill ${
              player.id === myId ? "bg-yellow text-ink" : "bg-paper text-ink"
            }`}
          >
            <QuipAvatar seed={player.id} index={avatarIndexFor(player, index)} size={38} mood="happy" />
            <span className="text-lg">{player.name}</span>
            <span className="ml-auto flex items-center gap-1.5">
              {index === 0 ? <VipBadge /> : null}
              {player.id === myId ? (
                <span className="rounded-full bg-ink px-2.5 py-0.5 text-xs text-paper">YOU</span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {isVip ? (
        <div className="mt-auto pt-4">
          <button
            type="button"
            onClick={() => void start()}
            disabled={!canStart}
            className="qp-btn h-16 w-full rounded-2xl bg-yellow px-3 font-display text-2xl leading-tight text-ink disabled:opacity-50"
          >
            {busy
              ? "Starting…"
              : missing > 0
                ? `Waiting for ${missing} more player${missing === 1 ? "" : "s"}…`
                : "EVERYBODY'S IN! START GAME"}
          </button>
          {note ? (
            <p className="mt-2 rounded-2xl bg-coral px-3 py-2 text-center text-sm font-bold text-paper qp-pill">{note}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function VipShowControls({
  code,
  token,
  room,
  run,
  compact = false,
}: {
  code: string;
  token: string;
  room: PublicRoom;
  run: ReturnType<typeof useRoom>["run"];
  compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const phase = room.phase.name;
  const label =
    phase === "final"
      ? "Play Again!"
      : phase === "writing"
        ? "Close Writing"
        : phase === "vote"
          ? "Reveal Votes!"
          : "Next →";

  async function go() {
    if (busy) return;
    primeAudio();
    playUiClick();
    setBusy(true);
    setNote("");
    const res = await run(
      phase === "final" ? { type: "rematch", code, token } : { type: "advance", code, token },
    );
    if (!res.ok) setNote(res.message);
    setBusy(false);
  }

  return (
    phase === "vote" ? null : (
    <div className={compact ? "mt-1.5 shrink-0" : "mt-3"}>
      <button
        type="button"
        onClick={() => void go()}
        disabled={busy}
        className={`qp-btn flex w-full items-center justify-center gap-2 rounded-2xl bg-paper font-display text-xl text-ink disabled:opacity-50 ${compact ? "h-10" : "h-12"}`}
      >
        <span className="rounded-full bg-coral px-2 py-0.5 text-[11px] font-bold tracking-wider text-paper">★ VIP</span>
        {busy ? "…" : label}
      </button>
      {note ? (
        <p className="mt-2 rounded-2xl bg-coral px-3 py-2 text-center text-sm font-bold text-paper qp-pill">{note}</p>
      ) : null}
    </div>
    )
  );
}

function Writer({
  code,
  token,
  you,
  run,
  mature = false,
}: {
  code: string;
  token: string;
  you: YouView;
  run: ReturnType<typeof useRoom>["run"];
  mature?: boolean;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [locked, setLocked] = useState(false);
  const key = you.prompts.map((prompt) => prompt.matchupId).join("|");

  useEffect(() => {
    setDrafts(Object.fromEntries(you.prompts.map((prompt) => [prompt.matchupId, prompt.text])));
    setLocked(false);
    setSlot(0);
  }, [key]);

  useEffect(() => {
    if (!key || you.prompts.length === 0) return;
    const handle = window.setTimeout(() => {
      void run({
        type: "drafts",
        code,
        token,
        entries: you.prompts.map((prompt) => ({
          matchupId: prompt.matchupId,
          text: drafts[prompt.matchupId] ?? "",
        })),
      });
    }, 600);
    return () => window.clearTimeout(handle);
  }, [drafts, key, code, token]);

  const [safetyOpen, setSafetyOpen] = useState<string | null>(null);
  const [safetyChoices, setSafetyChoices] = useState<string[]>([]);
  function offerSafetyQuips(matchupId: string) {
    playUiClick();
    const pool = [...(mature ? MATURE_SAFETY_QUIPS : SAFETY_QUIPS)];
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    setSafetyChoices(pool.slice(0, 3));
    setSafetyOpen(matchupId);
  }
  function useSafetyQuip(matchupId: string, quip: string) {
    playUiClick();
    setLocked(false);
    setDrafts((current) => ({ ...current, [matchupId]: limitAnswerInput(quip) }));
    setSafetyOpen(null);
  }

  const [slotRaw, setSlot] = useState(0);
  const slot = Math.min(slotRaw, Math.max(0, you.prompts.length - 1));
  const prompt = you.prompts[slot];
  const val = prompt ? (drafts[prompt.matchupId] ?? "") : "";
  const done = val.trim().length > 0;
  function goTo(next: number) {
    if (next < 0 || next >= you.prompts.length) return;
    playUiClick();
    setSafetyOpen(null);
    setSlot(next);
  }

  const filledCount = you.prompts.filter((p) => (drafts[p.matchupId] ?? "").trim().length > 0).length;
  const complete = you.prompts.length > 0 && filledCount === you.prompts.length;

  return (
    <form
      className="flex min-h-0 flex-1 flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!complete || sending) return;
        playUiClick();
        setSending(true);
        setError("");
        void run({
          type: "lock",
          code,
          token,
          entries: you.prompts.map((prompt) => ({
            matchupId: prompt.matchupId,
            text: drafts[prompt.matchupId] ?? "",
          })),
        }).then((res) => {
          setSending(false);
          if (!res.ok) setError(res.message);
          else setLocked(true);
        });
      }}
    >
      <div className="flex shrink-0 items-center justify-between">
        <p className="qp-title-sm text-2xl leading-none text-paper">Write {you.prompts.length}!</p>
        <span className="rounded-full bg-paper px-3 py-1 text-xs font-bold text-ink qp-pill">
          {filledCount} / {you.prompts.length} DONE
        </span>
      </div>

      {prompt ? (
        <div className="qp-card flex min-h-0 flex-1 flex-col rounded-3xl px-3 py-2.5">
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-electric px-2.5 py-0.5 text-xs font-bold tracking-wider text-paper">
              PROMPT {slot + 1} OF {you.prompts.length}
            </span>
            {done ? (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-green">
                <Check className="size-3.5" aria-hidden /> READY
              </span>
            ) : null}
          </div>
          <label className="flex min-h-[7.25rem] flex-1 flex-col">
            <span className="qp-phone-write-prompt mt-1.5 block font-bold leading-[1.08] text-ink">{prompt.prompt}</span>
            <textarea
              key={prompt.matchupId}
              value={val}
              rows={3}
              placeholder="Say something hilarious…"
              onChange={(event) => {
                setLocked(false);
                const next = limitAnswerInput(event.target.value);
                setDrafts((current) => ({ ...current, [prompt.matchupId]: next }));
              }}
              className="qp-phone-write-answer mt-1.5 min-h-[4.5rem] w-full flex-1 resize-none rounded-2xl border-3 border-ink bg-ink/5 px-3 py-2 font-bold leading-[1.08] text-ink outline-none [overflow-wrap:anywhere] focus:bg-yellow/15"
            />
          </label>
          <span
            className={`mt-1 block text-right text-sm font-bold tabular-nums ${
              ANSWER_MAX - answerLength(val) <= 5 ? "text-coral" : "text-ink/55"
            }`}
            aria-live="polite"
          >
            {Math.max(0, ANSWER_MAX - answerLength(val))} left
          </span>

          {/* Safety quips: prewritten funny answers for when you're stuck */}
          {safetyOpen === prompt.matchupId ? (
            <div className="mt-2 min-h-0 shrink overflow-y-auto rounded-2xl border-3 border-ink bg-yellow/25 p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-widest text-electric">SAFETY QUIPS · PICK ONE</span>
                <button
                  type="button"
                  onClick={() => setSafetyOpen(null)}
                  className="text-xs font-bold text-ink/70 underline underline-offset-2"
                >
                  Close
                </button>
              </div>
              <div className="mt-2 grid gap-1.5">
                {safetyChoices.map((quip) => (
                  <button
                    key={quip}
                    type="button"
                    onClick={() => useSafetyQuip(prompt.matchupId, quip)}
                    className="qp-btn rounded-xl bg-paper px-3 py-2 text-left text-lg font-bold text-ink"
                  >
                    {quip}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => offerSafetyQuips(prompt.matchupId)}
                className="mt-2 text-xs font-bold text-ink/70 underline underline-offset-2"
              >
                Show me three more
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => offerSafetyQuips(prompt.matchupId)}
              className="qp-btn mt-1.5 flex h-10 w-full shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-electric font-display text-lg text-paper"
            >
              <LifeBuoy className="size-5" aria-hidden /> Stuck? Use a safety quip
            </button>
          )}

          <div className="mt-1.5 flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => goTo(slot - 1)}
              disabled={slot === 0}
              className="qp-btn flex h-10 flex-1 items-center justify-center gap-1 rounded-2xl bg-paper font-display text-xl text-ink disabled:opacity-40"
            >
              <ChevronLeft className="size-5" aria-hidden /> Back
            </button>
            <div className="flex items-center gap-1.5 px-1" aria-hidden>
              {you.prompts.map((item, index) => (
                <span
                  key={item.matchupId}
                  className={`size-3 rounded-full border-2 border-ink ${
                    index === slot ? "bg-electric" : (drafts[item.matchupId] ?? "").trim() ? "bg-green" : "bg-paper"
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => goTo(slot + 1)}
              disabled={slot >= you.prompts.length - 1}
              className="qp-btn flex h-10 flex-1 items-center justify-center gap-1 rounded-2xl bg-paper font-display text-xl text-ink disabled:opacity-40"
            >
              Next <ChevronRight className="size-5" aria-hidden />
            </button>
          </div>
        </div>
      ) : null}

      {error ? <p className="rounded-2xl bg-coral px-3 py-2 font-bold text-paper qp-pill">{error}</p> : null}

      <button
        type="submit"
        disabled={!complete || sending}
        className={`qp-btn flex h-11 shrink-0 items-center justify-center gap-2 rounded-2xl font-display text-2xl disabled:opacity-45 ${
          locked ? "bg-green text-ink" : "bg-yellow text-ink"
        }`}
      >
        {locked ? (
          <>
            <Check className="size-6" aria-hidden /> LOCKED IN!
          </>
        ) : (
          <>
            <Send className="size-5" aria-hidden /> {sending ? "Sending…" : `Send all ${you.prompts.length}!`}
          </>
        )}
      </button>
    </form>
  );
}

function VotePad({
  code,
  token,
  room,
  you,
  run,
}: {
  code: string;
  token: string;
  room: PublicRoom;
  you: YouView;
  run: ReturnType<typeof useRoom>["run"];
}) {
  const matchup = room.matchup;
  const [error, setError] = useState("");
  if (!matchup) return null;
  const readingAnswers = room.phase.name === "vote" && room.phase.votesOpen === false;

  async function pick(side: "a" | "b") {
    playUiClick();
    setError("");
    const res = await run({ type: "vote", code, token, side });
    if (!res.ok) setError(res.message);
  }

  return (
    <div className="rise flex min-h-0 flex-1 flex-col">
      <div className="qp-card shrink-0 rounded-2xl px-3 py-1.5">
        <p className="text-[10px] font-bold tracking-widest text-electric">THE PROMPT</p>
        <div className="qp-phone-prompt-fit mt-0.5">
          <FitText
            as="p"
            text={matchup.prompt}
            maxPx={32}
            minPx={23}
            className="w-full font-bold leading-[1.06] text-ink"
          />
        </div>
      </div>

      {readingAnswers ? (
        <div className="mt-3 flex min-h-0 flex-1 flex-col items-center justify-center px-2 text-center">
          <p className="qp-title-sm text-3xl leading-tight text-paper">
            Listen up!
          </p>
          <p className="qp-title-sm mt-2 text-2xl leading-tight text-paper">
            The answers show up after the host reads them.
          </p>
        </div>
      ) : (
      <>
      {you.sittingOut ? (
        <p className="qp-title-sm mt-1 shrink-0 text-center text-xl leading-tight text-paper">You're in this one!</p>
      ) : null}

      <div className="mt-1.5 grid min-h-0 flex-1 grid-rows-2 gap-2">
        {(["a", "b"] as const).map((side) => {
          const text = side === "a" ? matchup.aText : matchup.bText;
          const picked = you.yourVote === side;
          const yours = you.yourSide === side;
          if (!you.canVote) {
            return (
              <article key={side} className="qp-card flex min-h-0 flex-col rounded-2xl px-3 py-1.5">
                <span className="inline-block w-fit shrink-0 rounded-full bg-ink px-2 py-0.5 text-[11px] font-bold leading-none text-paper">
                  {side.toUpperCase()}
                  {yours ? " · YOURS" : ""}
                </span>
                <div className="qp-phone-answer-fit mt-1 flex min-h-0 flex-1 items-center justify-center">
                  <FitText
                    as="p"
                    text={text}
                    maxPx={48}
                    minPx={34}
                    className="w-full text-center font-bold leading-[1.02] text-ink [overflow-wrap:anywhere]"
                  />
                </div>
              </article>
            );
          }
          return (
            <button
              key={side}
              type="button"
              onClick={() => void pick(side)}
              className={`qp-btn flex min-h-0 flex-col rounded-2xl px-3 py-1.5 text-left ${
                picked ? "bg-yellow text-ink" : "bg-paper text-ink"
              }`}
            >
              <div className="flex shrink-0 items-center justify-between">
                <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] font-bold leading-none text-paper">
                  ANSWER {side.toUpperCase()}
                </span>
                {picked ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-green px-2 py-0.5 text-[11px] font-bold leading-none text-ink">
                    <Check className="size-3" aria-hidden /> VOTED!
                  </span>
                ) : null}
              </div>
              <div className="qp-phone-answer-fit mt-1 flex min-h-0 flex-1 items-center justify-center">
                <FitText
                  as="span"
                  text={text}
                  maxPx={48}
                  minPx={34}
                  className="w-full text-center font-bold leading-[1.02] [overflow-wrap:anywhere]"
                />
              </div>
            </button>
          );
        })}
      </div>

      {you.sittingOut ? (
        <p className="mt-1 shrink-0 text-center text-sm font-bold leading-tight text-paper">
          No vote this round — eyes on the big screen!
        </p>
      ) : null}

      {room.phase.name === "reveal" ? (
        <div className="mt-1 shrink-0 rounded-2xl bg-ink px-3 py-1.5 text-center text-paper qp-pill">
          <p className="font-display text-xl leading-tight text-yellow">
            {matchup.unanimous ? "JUST SAY IT! 2X POINTS!" : matchup.tie ? "IT'S A TIE!" : "VOTES ARE IN!"}
          </p>
        </div>
      ) : null}

      {error ? <p className="mt-1 shrink-0 font-bold text-coral">{error}</p> : null}
      </>
      )}
    </div>
  );
}

function Rank({ room, you, title, big = false }: { room: PublicRoom; you: YouView; title: string; big?: boolean }) {
  const ranked = [...room.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const mine = ranked.findIndex((player) => player.id === you.playerId);
  const me = mine >= 0 ? ranked[mine] : null;
  return (
    <div className="rise flex flex-1 flex-col">
      <div className="qp-card rounded-3xl p-5 text-center">
        <p className="text-xs font-bold tracking-widest text-electric">{title.toUpperCase()}</p>
        {big && me ? (
          <div className="mt-2 flex items-center justify-center gap-2">
            {mine === 0 ? <Trophy className="size-9 text-yellow" aria-hidden /> : null}
            <p className="font-display text-6xl leading-none text-ink">#{mine + 1}</p>
          </div>
        ) : null}
        {me ? <p className="mt-1 font-display text-2xl tabular-nums text-ink">{me.score} pts</p> : null}
      </div>

      <ol className="mt-4 grid gap-2.5">
        {ranked.map((player, index) => {
          const origIdx = room.players.findIndex((p) => p.id === player.id);
          return (
            <li
              key={player.id}
              className={`flex items-center justify-between rounded-2xl px-3.5 py-2.5 font-bold qp-pill ${
                player.id === you.playerId ? "bg-yellow text-ink" : "bg-paper text-ink"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span className="font-display text-xl">#{index + 1}</span>
                <QuipAvatar
                  seed={player.id}
                  index={avatarIndexFor(player, origIdx >= 0 ? origIdx : index)}
                  size={34}
                  mood={index === 0 ? "winner" : "happy"}
                />
                <span className="text-lg">{player.name}</span>
              </span>
              <span className="font-display text-xl tabular-nums">{player.score}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
