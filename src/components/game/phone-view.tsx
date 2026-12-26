import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ACCENT, TimerChip, Wordmark, endsAtOf, useServerNow } from "@/components/game/chrome";
import { usePhaseChime } from "@/components/game/use-chime";
import { useRoom } from "@/components/game/use-room";
import { ANSWER_MAX, cleanName } from "@/lib/game/content";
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
    <main className="grid min-h-dvh place-items-center bg-paper px-6 text-center text-ink">
      <p className="font-display text-3xl">{children}</p>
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
    <main className="safe-top safe-bottom mx-auto flex min-h-dvh w-full max-w-md flex-col bg-paper px-4 py-6 text-ink">
      <Wordmark ink={false} />
      <p className="mt-6 font-display text-5xl leading-none text-ink">
        JUST <span className="text-yellow">SAY IT</span>
      </p>
      <p className="mt-3 text-lg font-bold text-ink/70">Room {code}</p>
      <form
        className="mt-6 flex flex-1 flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          onJoin();
        }}
      >
        <label className="text-sm font-bold text-ink/60" htmlFor="player-name">
          Your name
        </label>
        <input
          id="player-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="nickname"
          autoCapitalize="words"
          maxLength={14}
          placeholder="Name"
          className="mt-2 h-14 rounded-2xl bg-ink/5 px-4 text-lg font-bold text-ink outline-none focus:ring-2 focus:ring-ink"
        />
        {error ? <p className="mt-3 font-bold text-purple">{error}</p> : null}
        <button
          type="submit"
          disabled={joining}
          className="mt-auto h-14 rounded-2xl bg-yellow font-display text-2xl text-on-yellow press disabled:opacity-50"
        >
          {joining ? "Joining…" : "I'm in"}
        </button>
      </form>
      <Link to="/" className="mt-4 text-center text-sm font-bold text-ink/60">
        Wrong room
      </Link>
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
  const full =
    room.phase.name === "intro" ||
    room.phase.name === "vote" ||
    room.phase.name === "reveal" ||
    room.phase.name === "score" ||
    room.phase.name === "round3";
  const shell = full ? ACCENT[room.accent] : "bg-paper text-ink";

  return (
    <main className={`safe-top safe-bottom min-h-dvh ${shell}`}>
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 py-4">
        <header className="flex items-center justify-between gap-3">
          {full ? <Wordmark /> : <p className="font-display text-xl text-ink">JUST SAY IT</p>}
          <TimerChip ms={clock} />
        </header>
        <div className="mt-4 flex flex-1 flex-col">
          {room.phase.name === "lobby" ? <Waiting room={room} /> : null}
          {room.phase.name === "intro" && room.round ? (
            <div className="rise flex flex-1 flex-col justify-center">
              <p className="font-display text-5xl leading-none">{room.round.title}</p>
              <p className="mt-3 text-lg font-bold">{room.round.detail}</p>
              <p className="mt-2 font-bold">Four prompts are about to hit this phone.</p>
            </div>
          ) : null}
          {room.phase.name === "writing" ? (
            <Writer code={code} token={token} you={you} run={run} />
          ) : null}
          {(room.phase.name === "vote" || room.phase.name === "reveal") && room.matchup ? (
            <VotePad code={code} token={token} room={room} you={you} run={run} />
          ) : null}
          {room.phase.name === "score" ? <Rank room={room} you={you} title="Scores" /> : null}
          {room.phase.name === "round3" ? (
            <div className="rise flex flex-1 flex-col justify-center">
              <p className="font-display text-5xl leading-none">Round 3 is done.</p>
              <p className="mt-3 text-lg font-bold">Watch the big screen. The podium is next.</p>
            </div>
          ) : null}
          {room.phase.name === "final" ? <Rank room={room} you={you} title="You finished" big /> : null}
        </div>
        {netError ? <p className="mt-3 font-bold">{netError}</p> : null}
      </div>
    </main>
  );
}

function Waiting({ room }: { room: PublicRoom }) {
  return (
    <div className="flex flex-1 flex-col">
      <p className="font-display text-4xl leading-none text-ink">You're in.</p>
      <p className="mt-2 font-bold text-ink/70">The host starts when the room is ready.</p>
      <ul className="mt-4 grid gap-2">
        {room.players.map((player) => (
          <li key={player.id} className="rounded-2xl bg-yellow px-4 py-3 font-bold text-on-yellow">
            {player.name}
          </li>
        ))}
      </ul>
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
  const key = you.prompts.map((prompt) => prompt.matchupId).join("|");

  useEffect(() => {
    setDrafts(Object.fromEntries(you.prompts.map((prompt) => [prompt.matchupId, prompt.text])));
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

  const complete = you.prompts.every((prompt) => (drafts[prompt.matchupId] ?? "").trim().length > 0);

  return (
    <form
      className="flex flex-1 flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!complete || sending) return;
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
        });
      }}
    >
      <p className="font-display text-3xl leading-none text-ink">Four prompts. Just say it.</p>
      {you.prompts.map((prompt, index) => (
        <label key={prompt.matchupId} className="rounded-3xl bg-ink/5 p-4">
          <span className="text-xs font-bold tracking-widest text-ink/50">PROMPT {index + 1}</span>
          <span className="mt-1 block text-lg font-bold leading-snug text-ink">{prompt.prompt}</span>
          <textarea
            value={drafts[prompt.matchupId] ?? ""}
            maxLength={ANSWER_MAX}
            rows={2}
            placeholder="Just say it"
            onChange={(event) =>
              setDrafts((current) => ({ ...current, [prompt.matchupId]: event.target.value }))
            }
            className="mt-3 w-full resize-none rounded-2xl bg-paper px-3 py-3 text-base font-bold text-ink outline-none focus:ring-2 focus:ring-ink"
          />
          <span className="mt-1 block text-right text-xs font-bold tabular-nums text-ink/50">
            {(drafts[prompt.matchupId] ?? "").length}/{ANSWER_MAX}
          </span>
        </label>
      ))}
      {error ? <p className="font-bold text-purple">{error}</p> : null}
      <button
        type="submit"
        disabled={!complete || sending}
        className="mt-auto h-14 rounded-2xl bg-yellow font-display text-2xl text-on-yellow press disabled:opacity-40"
      >
        {sending ? "Sending…" : "Send all four"}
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
    setError("");
    const res = await run({ type: "vote", code, token, side });
    if (!res.ok) setError(res.message);
  }

  return (
    <div className="rise flex flex-1 flex-col">
      <p className="text-lg font-bold">{matchup.prompt}</p>
      {you.sittingOut ? <p className="mt-2 font-display text-3xl leading-none">You're in this one.</p> : null}
      <div className="mt-4 grid gap-3">
        {(["a", "b"] as const).map((side) => {
          const text = side === "a" ? matchup.aText : matchup.bText;
          const picked = you.yourVote === side;
          const yours = you.yourSide === side;
          if (!you.canVote) {
            return (
              <article key={side} className="rounded-3xl bg-paper p-4 text-ink">
                <p className="text-xs font-bold tracking-widest">{side.toUpperCase()}{yours ? " · YOURS" : ""}</p>
                <p className="mt-1 text-xl font-bold">{text}</p>
              </article>
            );
          }
          return (
            <button
              key={side}
              type="button"
              onClick={() => void pick(side)}
              className={`rounded-3xl p-4 text-left ${picked ? "bg-ink text-paper" : "bg-paper text-ink"} press`}
            >
              <span className="text-xs font-bold tracking-widest">
                {side.toUpperCase()}
                {yours ? " · YOURS" : ""}
                {picked ? " · LOCKED" : ""}
              </span>
              <span className="mt-1 block text-xl font-bold">{text}</span>
            </button>
          );
        })}
      </div>
      {you.sittingOut ? <p className="mt-3 font-bold">No vote. Eyes on the big screen.</p> : null}
      {room.phase.name === "reveal" ? (
        <p className="mt-3 font-display text-2xl">
          {matchup.unanimous ? "JUST SAY IT. Doubled." : matchup.tie ? "Split." : "Votes are in."}
        </p>
      ) : null}
      {error ? <p className="mt-2 font-bold">{error}</p> : null}
    </div>
  );
}

function Rank({ room, you, title, big = false }: { room: PublicRoom; you: YouView; title: string; big?: boolean }) {
  const ranked = [...room.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const mine = ranked.findIndex((player) => player.id === you.playerId);
  const me = mine >= 0 ? ranked[mine] : null;
  return (
    <div className="rise flex flex-1 flex-col">
      <p className="font-display text-4xl leading-none">{title}</p>
      {big && me ? <p className="mt-2 font-display text-7xl leading-none">#{mine + 1}</p> : null}
      {me ? <p className="mt-1 text-xl font-bold tabular-nums">{me.score} points</p> : null}
      <ol className="mt-4 grid gap-2">
        {ranked.map((player, index) => (
          <li
            key={player.id}
            className={`flex justify-between rounded-2xl px-3 py-2 font-bold ${
              player.id === you.playerId ? "bg-ink text-paper" : "bg-paper/80 text-ink"
            }`}
          >
            <span>
              {index + 1} {player.name}
            </span>
            <span className="tabular-nums">{player.score}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
