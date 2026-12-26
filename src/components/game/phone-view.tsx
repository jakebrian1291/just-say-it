import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, Send, Trophy } from "lucide-react";
import { ACCENT, TimerChip, Wordmark, endsAtOf, useServerNow } from "@/components/game/chrome";
import { usePhaseChime } from "@/components/game/use-chime";
import { useRoom } from "@/components/game/use-room";
import { QuipAvatar } from "@/lib/game/avatars";
import { ANSWER_MAX, cleanName } from "@/lib/game/content";
import { playUiClick, primeAudio } from "@/lib/game/sfx";
import { nameKey, newToken, playerKey } from "@/lib/game/session";
import type { PublicRoom, YouView } from "@/lib/game/types";

export function PhoneScreen({ code }: { code: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("");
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
          const res = await roomApi.run({ type: "join", code, token: next, name: cleaned });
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
    <main className="qp-studio qp-studio-blue grid min-h-dvh place-items-center px-6 text-center">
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
  onJoin,
}: {
  code: string;
  name: string;
  setName: (value: string) => void;
  error: string;
  joining: boolean;
  onJoin: () => void;
}) {
  return (
    <main className="qp-studio qp-studio-blue safe-top safe-bottom min-h-dvh px-4 py-6">
      <div className="mx-auto flex min-h-[calc(100dvh-3rem)] w-full max-w-md flex-col">
        <div className="flex items-center justify-between">
          <Wordmark />
          <span className="rounded-xl bg-yellow px-3 py-1 font-display text-lg tracking-widest text-ink qp-pill">
            {code}
          </span>
        </div>

        <div className="qp-card mt-6 flex flex-1 flex-col rounded-3xl p-5">
          <div className="flex items-center gap-3">
            <QuipAvatar seed={name.trim() || code} size={64} mood="happy" className="qp-avatar-bob" />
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
    return ends == null ? null : Math.max(0, ends - now);
  })();
  usePhaseChime(room.phase.name);

  const meIndex = room.players.findIndex((p) => p.id === you.playerId);
  const isVip = meIndex === 0 && you.playerId != null;
  const me = meIndex >= 0 ? room.players[meIndex] : null;
  const studioClass =
    room.phase.name === "lobby" || room.phase.name === "final"
      ? "qp-studio qp-studio-blue"
      : ACCENT[room.accent];

  return (
    <main className={`safe-top safe-bottom min-h-dvh ${studioClass}`}>
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 py-4">
        <header className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {me ? (
              <div className="flex items-center gap-1.5 rounded-full bg-paper py-1 pr-3 pl-1.5 text-ink qp-pill">
                <QuipAvatar seed={me.id} index={meIndex} size={30} mood="happy" />
                <span className="max-w-[7.5rem] truncate text-sm font-bold">{me.name}</span>
                {meIndex === 0 ? <VipBadge /> : null}
              </div>
            ) : (
              <Wordmark />
            )}
          </div>
          <TimerChip ms={clock} />
        </header>

        <div className="mt-4 flex flex-1 flex-col">
          {room.phase.name === "lobby" ? (
            <Waiting room={room} myId={you.playerId} code={code} token={token} run={run} />
          ) : null}
          {room.phase.name === "intro" && room.round ? (
            <div className="rise flex flex-1 flex-col justify-center">
              <div className="qp-card rounded-3xl p-6 text-center">
                <p className="text-xs font-bold tracking-widest text-electric">{room.round.kicker}</p>
                <p className="mt-1 font-display text-5xl leading-none text-ink">{room.round.title}</p>
                <p className="mt-3 text-lg font-bold text-ink/80">{room.round.detail}</p>
                <p className="mt-3 rounded-2xl bg-yellow px-4 py-2 text-sm font-bold text-ink qp-pill">
                  Four prompts are about to hit your phone!
                </p>
              </div>
            </div>
          ) : null}
          {room.phase.name === "writing" ? (
            <Writer code={code} token={token} you={you} run={run} />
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
          <VipShowControls code={code} token={token} room={room} run={run} />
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
      <ul className="mt-4 grid gap-2.5">
        {room.players.map((player, index) => (
          <li
            key={player.id}
            className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 font-bold qp-pill ${
              player.id === myId ? "bg-yellow text-ink" : "bg-paper text-ink"
            }`}
          >
            <QuipAvatar seed={player.id} index={index} size={38} mood="happy" />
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
}: {
  code: string;
  token: string;
  room: PublicRoom;
  run: ReturnType<typeof useRoom>["run"];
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
    <div className="mt-3">
      <button
        type="button"
        onClick={() => void go()}
        disabled={busy}
        className="qp-btn flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-paper font-display text-xl text-ink disabled:opacity-50"
      >
        <span className="rounded-full bg-coral px-2 py-0.5 text-[11px] font-bold tracking-wider text-paper">★ VIP</span>
        {busy ? "…" : label}
      </button>
      {note ? (
        <p className="mt-2 rounded-2xl bg-coral px-3 py-2 text-center text-sm font-bold text-paper qp-pill">{note}</p>
      ) : null}
    </div>
  );
}

function Writer({
  code,
  token,
  you,
  run,
}: {
  code: string;
  token: string;
  you: YouView;
  run: ReturnType<typeof useRoom>["run"];
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [locked, setLocked] = useState(false);
  const key = you.prompts.map((prompt) => prompt.matchupId).join("|");

  useEffect(() => {
    setDrafts(Object.fromEntries(you.prompts.map((prompt) => [prompt.matchupId, prompt.text])));
    setLocked(false);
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

  const filledCount = you.prompts.filter((p) => (drafts[p.matchupId] ?? "").trim().length > 0).length;
  const complete = you.prompts.length > 0 && filledCount === you.prompts.length;

  return (
    <form
      className="flex flex-1 flex-col gap-3 pb-4"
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
      <div className="flex items-center justify-between">
        <p className="qp-title-sm text-3xl leading-none text-paper">Write four!</p>
        <span className="rounded-full bg-paper px-3 py-1 text-xs font-bold text-ink qp-pill">
          {filledCount} / {you.prompts.length} DONE
        </span>
      </div>

      {you.prompts.map((prompt, index) => {
        const val = drafts[prompt.matchupId] ?? "";
        const done = val.trim().length > 0;
        return (
          <label key={prompt.matchupId} className="qp-card block rounded-3xl p-4">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-electric px-2.5 py-0.5 text-xs font-bold tracking-wider text-paper">
                PROMPT {index + 1}
              </span>
              {done ? (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-green">
                  <Check className="size-3.5" aria-hidden /> READY
                </span>
              ) : null}
            </div>
            <span className="mt-2 block text-lg font-bold leading-snug text-ink">{prompt.prompt}</span>
            <textarea
              value={val}
              maxLength={ANSWER_MAX}
              rows={2}
              placeholder="Say something hilarious…"
              onChange={(event) => {
                setLocked(false);
                setDrafts((current) => ({ ...current, [prompt.matchupId]: event.target.value }));
              }}
              className="mt-2.5 w-full resize-none rounded-2xl border-3 border-ink bg-ink/5 px-3 py-2.5 text-base font-bold text-ink outline-none focus:bg-yellow/15"
            />
            <span className="mt-1 block text-right text-xs font-bold tabular-nums text-ink/55">
              {val.length}/{ANSWER_MAX}
            </span>
          </label>
        );
      })}

      {error ? <p className="rounded-2xl bg-coral px-3 py-2 font-bold text-paper qp-pill">{error}</p> : null}

      <button
        type="submit"
        disabled={!complete || sending}
        className={`qp-btn mt-1 flex h-14 items-center justify-center gap-2 rounded-2xl font-display text-2xl disabled:opacity-45 ${
          locked ? "bg-green text-ink" : "bg-yellow text-ink"
        }`}
      >
        {locked ? (
          <>
            <Check className="size-6" aria-hidden /> LOCKED IN!
          </>
        ) : (
          <>
            <Send className="size-5" aria-hidden /> {sending ? "Sending…" : "Send all four!"}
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

  async function pick(side: "a" | "b") {
    playUiClick();
    setError("");
    const res = await run({ type: "vote", code, token, side });
    if (!res.ok) setError(res.message);
  }

  return (
    <div className="rise flex flex-1 flex-col">
      <div className="qp-card rounded-3xl p-4">
        <p className="text-xs font-bold tracking-widest text-electric">THE PROMPT</p>
        <p className="mt-1 text-xl font-bold leading-snug text-ink">{matchup.prompt}</p>
      </div>

      {you.sittingOut ? (
        <p className="qp-title-sm mt-4 text-center text-3xl text-paper">You're in this one!</p>
      ) : null}

      <div className="mt-4 grid gap-3.5">
        {(["a", "b"] as const).map((side) => {
          const text = side === "a" ? matchup.aText : matchup.bText;
          const picked = you.yourVote === side;
          const yours = you.yourSide === side;
          if (!you.canVote) {
            return (
              <article key={side} className="qp-card rounded-3xl p-4">
                <span className="inline-block rounded-full bg-ink px-2.5 py-0.5 text-xs font-bold text-paper">
                  {side.toUpperCase()}
                  {yours ? " · YOURS" : ""}
                </span>
                <p className="mt-2 text-xl font-bold text-ink">{text}</p>
              </article>
            );
          }
          return (
            <button
              key={side}
              type="button"
              onClick={() => void pick(side)}
              className={`qp-btn rounded-3xl p-4 text-left ${
                picked ? "bg-yellow text-ink" : "bg-paper text-ink"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-ink px-2.5 py-0.5 text-xs font-bold text-paper">
                  ANSWER {side.toUpperCase()}
                </span>
                {picked ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-green px-2.5 py-0.5 text-xs font-bold text-ink">
                    <Check className="size-3.5" aria-hidden /> VOTED!
                  </span>
                ) : null}
              </div>
              <span className="mt-2 block text-2xl font-bold leading-snug">{text}</span>
            </button>
          );
        })}
      </div>

      {you.sittingOut ? (
        <p className="mt-4 text-center text-base font-bold text-paper">
          No vote this round — eyes on the big screen!
        </p>
      ) : null}

      {room.phase.name === "reveal" ? (
        <div className="mt-4 rounded-2xl bg-ink px-4 py-3 text-center text-paper qp-pill">
          <p className="font-display text-2xl text-yellow">
            {matchup.unanimous ? "JUST SAY IT! 2X POINTS!" : matchup.tie ? "IT'S A TIE!" : "VOTES ARE IN!"}
          </p>
        </div>
      ) : null}

      {error ? <p className="mt-2 font-bold text-coral">{error}</p> : null}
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
                  index={origIdx >= 0 ? origIdx : index}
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
