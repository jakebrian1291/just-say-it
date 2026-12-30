import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { QuipAvatar } from "@/lib/game/avatars";
import type { JuView } from "@/lib/just-us/engine";
import { juPrime, juSfx } from "@/lib/just-us/audio";
import { JuBackdrop, JuWordmark, juEndTitle } from "./host";
import { juPlayerKey, useJuRoom } from "./use-ju-room";

const ANSWER_MAX = 65;

function CharPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="ju-chars" role="radiogroup" aria-label="Pick a character">
      {Array.from({ length: 8 }, (_, i) => (
        <button
          key={i}
          type="button"
          role="radio"
          aria-checked={value === i}
          aria-label={"Character " + (i + 1)}
          className={"ju-char" + (value === i ? " is-picked" : "")}
          onClick={() => {
            juSfx("click");
            onChange(i);
          }}
        >
          <QuipAvatar seed={"c" + i} index={i} size={44} mood={value === i ? "hyped" : "idle"} />
        </button>
      ))}
    </div>
  );
}

function PhoneShell({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="ju ju-phone">
      <JuBackdrop />
      <div className="ju-phone-body">{children}</div>
      {footer ? <div className="ju-phone-footer">{footer}</div> : null}
    </main>
  );
}

function Waiting({ title, sub, room }: { title: string; sub?: string; room?: JuView }) {
  return (
    <PhoneShell>
      <div className="ju-phone-wait">
        <JuWordmark small />
        <h2 className="ju-phone-q">{title}</h2>
        {sub ? <p className="ju-phone-sub">{sub}</p> : null}
        {room ? (
          <div className="ju-status-row">
            {room.players.map((p) => (
              <span key={p.id} className={"ju-status " + (room.done[p.id] ? "is-done" : "")}>
                <QuipAvatar seed={p.id} index={p.avatar} size={44} mood={room.done[p.id] ? "happy" : "idle"} />
                <span>{p.name}</span>
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </PhoneShell>
  );
}

export function JuPhone({ code }: { code: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);
  useEffect(() => {
    let t = localStorage.getItem(juPlayerKey(code));
    if (t) setJoined(true);
    else {
      t = crypto.randomUUID();
      localStorage.setItem(juPlayerKey(code), t);
    }
    setToken(t);
  }, [code]);

  const { result, run } = useJuRoom(code, token === null ? null : joined ? "player" : "guest", token ?? "");
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState(0);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const room = result && result.ok ? result.room : null;
  const you = result && result.ok ? result.you : null;
  const me = room?.players.find((p) => p.id === you) ?? null;
  const partner = room?.players.find((p) => p.id !== you) ?? null;
  const isVip = Boolean(me?.vip);
  const stepKey = (room?.phase ?? "") + ":" + (room?.round ?? 0);
  const [seenStep, setSeenStep] = useState("");
  if (stepKey !== seenStep) {
    setSeenStep(stepKey);
    setText("");
  }

  useEffect(() => {
    if (result && !result.ok && result.rejoin && joined) {
      setJoined(false);
    }
  }, [result, joined]);

  if (result && !result.ok && !joined && !result.rejoin) {
    return (
      <PhoneShell>
        <div className="ju-phone-wait">
          <p className="ju-phone-q">{result.message}</p>
          <Link to="/just-us" className="ju-btn ju-btn-gold">Back</Link>
        </div>
      </PhoneShell>
    );
  }
  if (result && !result.ok && result.rejoin && !joined && result.message.startsWith("No Just Us")) {
    return (
      <PhoneShell>
        <div className="ju-phone-wait">
          <p className="ju-phone-q">{result.message}</p>
          <Link to="/just-us" className="ju-btn ju-btn-gold">Back</Link>
        </div>
      </PhoneShell>
    );
  }

  if (!joined || !me) {
    return (
      <PhoneShell>
        <form
          className="ju-phone-join"
          onSubmit={async (e) => {
            e.preventDefault();
            juPrime();
            setBusy(true);
            const res = await run({ type: "join", name, avatar });
            setBusy(false);
            if (!res.ok) setError(res.message);
            else {
              setJoined(true);
              juSfx("join");
            }
          }}
        >
          <JuWordmark small />
          <p className="ju-eyebrow">Room {code}</p>
          <label className="ju-label" htmlFor="ju-name">
            Your name
          </label>
          <input
            id="ju-name"
            className="ju-input"
            value={name}
            maxLength={14}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            autoComplete="off"
          />
          <span className="ju-label">Pick a character</span>
          <CharPicker value={avatar} onChange={setAvatar} />
          {error ? <p className="ju-error">{error}</p> : null}
          <button type="submit" className="ju-btn ju-btn-gold ju-btn-big" disabled={busy || !name.trim()}>
            {busy ? "Joining…" : "I'm in"}
          </button>
        </form>
      </PhoneShell>
    );
  }

  const vipControls = (kind: "next" | "end") =>
    isVip ? (
      kind === "next" ? (
        <button type="button" className="ju-btn ju-btn-gold ju-btn-big" onClick={() => void run({ type: "next" })}>
          {room && room.round + 1 >= room.totalRounds ? "See results" : "Next round"}
        </button>
      ) : (
        <div className="ju-end-actions">
          <button type="button" className="ju-btn ju-btn-gold ju-btn-big" onClick={() => void run({ type: "again", switchMode: false })}>
            Play Again
          </button>
          <button type="button" className="ju-btn ju-btn-rose ju-btn-big" onClick={() => void run({ type: "again", switchMode: true })}>
            Switch Mode
          </button>
        </div>
      )
    ) : (
      <p className="ju-phone-sub">{kind === "next" ? "Waiting for " : "Waiting for "}{room?.players[0]?.name} (VIP) to {kind === "next" ? "continue" : "choose"}.</p>
    );

  if (!room) return <Waiting title="Connecting…" />;

  if (room.phase === "lobby") {
    return <Waiting title={"You're in, " + me.name + "!"} sub="Waiting for your partner to join…" />;
  }

  if (room.phase === "pick-mode") {
    if (!isVip) return <Waiting title="Pick a mode" sub={(room.players[0]?.name ?? "The VIP") + " is picking the mode."} />;
    return (
      <PhoneShell>
        <div className="ju-phone-pick">
          <h2 className="ju-phone-q">Pick a mode</h2>
          <button
            type="button"
            className="ju-mode-card ju-mode-btn"
            onClick={() => {
              juSfx("click");
              void run({ type: "mode", mode: "most-likely" });
            }}
          >
            <span className="ju-mode-kicker">10 rounds</span>
            <h2>Most Likely</h2>
            <p>Who&rsquo;s more likely to&hellip;? Agree to score.</p>
          </button>
          <button
            type="button"
            className="ju-mode-card ju-mode-btn"
            onClick={() => {
              juSfx("click");
              void run({ type: "mode", mode: "read-my-mind" });
            }}
          >
            <span className="ju-mode-kicker">8 rounds</span>
            <h2>Read My Mind</h2>
            <p>Answer the prompt, then guess what your partner wrote.</p>
          </button>
        </div>
      </PhoneShell>
    );
  }

  if (room.phase === "ml-answer") {
    const picked = room.mine?.pick;
    if (picked) return <Waiting title="Locked in!" sub={"Waiting for " + (partner?.name ?? "your partner") + "…"} room={room} />;
    return (
      <PhoneShell>
        <div className="ju-phone-write">
          <p className="ju-phone-kicker">Who&rsquo;s more likely to&hellip;</p>
          <h2 className="ju-phone-q">{room.prompt}?</h2>
          <div className="ju-pick-two">
            {room.players.map((p) => (
              <button
                key={p.id}
                type="button"
                className="ju-pick-btn"
                onClick={() => {
                  juPrime();
                  juSfx("lock");
                  void run({ type: "mlPick", targetId: p.id });
                }}
              >
                <QuipAvatar seed={p.id} index={p.avatar} size={72} mood="happy" />
                <span>{p.id === me.id ? p.name + " (you)" : p.name}</span>
              </button>
            ))}
          </div>
          <p className="ju-phone-sub">Your pick stays secret until you both answer.</p>
        </div>
      </PhoneShell>
    );
  }

  if (room.phase === "ml-reveal" || room.phase === "rmm-reveal") {
    const r = room.reveal;
    let headline = "";
    if (room.phase === "ml-reveal" && r) headline = r.success ? "In sync!" : "Not this time!";
    if (room.phase === "rmm-reveal" && r) {
      const hits = Object.values(r.hits ?? {}).filter(Boolean).length;
      headline = hits === 2 ? "Double mind meld!" : hits === 1 ? "One mind meld!" : "Missed connections!";
    }
    return (
      <PhoneShell footer={vipControls("next")}>
        <div className="ju-phone-wait">
          <p className="ju-phone-kicker">Round {room.round + 1} of {room.totalRounds}</p>
          <h2 className="ju-phone-q">{headline}</h2>
          {room.phase === "rmm-reveal" && r
            ? room.players.map((p) => (
                <p key={p.id} className="ju-phone-sub">
                  <b>{p.name}:</b> {r.answers?.[p.id]}
                </p>
              ))
            : null}
          <p className="ju-phone-sub">Look at the big screen!</p>
        </div>
      </PhoneShell>
    );
  }

  if (room.phase === "rmm-write" || room.phase === "rmm-guess") {
    const guessing = room.phase === "rmm-guess";
    const locked = guessing ? room.mine?.guess : room.mine?.answer;
    if (locked) {
      return (
        <Waiting
          title="Locked in!"
          sub={"Waiting for " + (partner?.name ?? "your partner") + "…"}
          room={room}
        />
      );
    }
    const left = ANSWER_MAX - text.length;
    return (
      <PhoneShell
        footer={
          <button
            type="button"
            className="ju-btn ju-btn-gold ju-btn-big ju-next"
            disabled={!text.trim() || busy}
            onClick={async () => {
              juPrime();
              setBusy(true);
              const res = await run({ type: guessing ? "guess" : "answer", text });
              setBusy(false);
              if (!res.ok) setError(res.message);
              else juSfx("lock");
            }}
          >
            Next
          </button>
        }
      >
        <div className="ju-phone-write">
          <p className="ju-phone-kicker">{guessing ? "Read their mind" : "Read My Mind"}</p>
          <h2 className="ju-phone-q">
            {guessing ? "What did " + (partner?.name ?? "your partner") + " write?" : room.prompt}
          </h2>
          {guessing ? <p className="ju-phone-sub">{room.prompt}</p> : null}
          {guessing && room.mine?.answer ? (
            <p className="ju-phone-sub">
              Your answer: <b>{room.mine.answer}</b>
            </p>
          ) : null}
          <label className="ju-answer-box">
            <textarea
              value={text}
              rows={3}
              maxLength={ANSWER_MAX}
              placeholder={guessing ? "Your guess…" : "Your answer…"}
              onChange={(e) => setText(e.target.value.slice(0, ANSWER_MAX))}
            />
            <span className={"ju-left" + (left <= 5 ? " is-low" : "")}>{left} left</span>
          </label>
          {error ? <p className="ju-error">{error}</p> : null}
        </div>
      </PhoneShell>
    );
  }

  // end
  const mode = room.mode ?? room.lastMode;
  return (
    <PhoneShell footer={vipControls("end")}>
      <div className="ju-phone-wait">
        <p className="ju-phone-kicker">{mode === "read-my-mind" ? "Read My Mind" : "Most Likely"}</p>
        <div className="ju-end-pct is-phone">{room.percent}%</div>
        <p className="ju-phone-sub">{mode === "read-my-mind" ? "mind meld" : "in sync"}</p>
        <h2 className="ju-phone-q">{juEndTitle(room.percent)}</h2>
      </div>
    </PhoneShell>
  );
}
