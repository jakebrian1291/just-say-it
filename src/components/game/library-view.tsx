import type { CSSProperties, ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Play, Clock, Gamepad2 } from "lucide-react";
import { LIBRARY_GAMES, type LibraryGame } from "@/lib/game/library";
import { QuipAvatar } from "@/lib/game/avatars";

function JustSayItArt() {
  return (
    <div className="lib-art lib-art-jsi" aria-hidden="true">
      <span className="lib-bubble lib-bubble-a">“My group chat”</span>
      <span className="lib-bubble lib-bubble-b">“Just say it!”</span>
      <div className="lib-avatars">
        <QuipAvatar seed="mascot-a" index={0} size={92} mood="hyped" className="qp-avatar-bob" />
        <QuipAvatar
          seed="mascot-b"
          index={1}
          size={112}
          mood="winner"
          className="qp-avatar-bob"
          style={{ animationDelay: "0.35s" }}
        />
        <QuipAvatar
          seed="mascot-c"
          index={2}
          size={86}
          mood="happy"
          className="qp-avatar-bob"
          style={{ animationDelay: "0.7s" }}
        />
      </div>
    </div>
  );
}

function BibleJeopardyArt() {
  const values = ["100", "200", "300", "400", "500"];
  return (
    <div className="lib-art lib-art-bj" aria-hidden="true">
      <div className="lib-bj-board">
        {[0, 1, 2].map((col) => (
          <div key={col} className="lib-bj-col">
            <span className="lib-bj-cat" />
            {values.slice(col, col + 3).map((v, i) => (
              <span key={i} className="lib-bj-cell">
                {v}
              </span>
            ))}
          </div>
        ))}
      </div>
      <span className="lib-bj-cross">✦</span>
    </div>
  );
}

function GenericArt() {
  return (
    <div className="lib-art lib-art-generic" aria-hidden="true">
      <Gamepad2 className="lib-generic-icon" />
    </div>
  );
}

const ART: Record<LibraryGame["art"], () => ReactNode> = {
  "just-say-it": JustSayItArt,
  "bible-jeopardy": BibleJeopardyArt,
  generic: GenericArt,
};

function BannerBody({ game, index }: { game: LibraryGame; index: number }) {
  const Art = ART[game.art] ?? GenericArt;
  const live = Boolean(game.href);
  return (
    <>
      <div className="lib-banner-copy">
        <span className="lib-kicker">{game.kicker}</span>
        <h2 className="lib-title">
          {game.titleLines
            ? game.titleLines.map((line) => (
                <span key={line} className="lib-title-line">
                  {line}
                </span>
              ))
            : game.title}
        </h2>
        <p className="lib-blurb">{game.blurb}</p>
        <div className="lib-tags">
          {game.tags.map((tag) => (
            <span key={tag} className="lib-tag">
              {tag}
            </span>
          ))}
        </div>
        {live ? (
          <span className="lib-cta lib-cta-play">
            <Play className="lib-cta-icon" aria-hidden />
            Play now
          </span>
        ) : (
          <span className="lib-cta lib-cta-soon">
            <Clock className="lib-cta-icon" aria-hidden />
            Coming soon
          </span>
        )}
      </div>
      <Art />
      <span className="lib-index" aria-hidden="true">
        {String(index + 1).padStart(2, "0")}
      </span>
    </>
  );
}

function Banner({ game, index }: { game: LibraryGame; index: number }) {
  const cls = `lib-banner lib-theme-${game.art}` + (game.href ? " is-live" : " is-soon");
  const style = { "--i": index } as CSSProperties;
  if (!game.href) {
    return (
      <div className={cls} style={style} aria-label={`${game.title}, coming soon`}>
        <BannerBody game={game} index={index} />
      </div>
    );
  }
  if (game.external) {
    return (
      <a className={cls} style={style} href={game.href} aria-label={`Play ${game.title}`}>
        <BannerBody game={game} index={index} />
      </a>
    );
  }
  return (
    <Link className={cls} style={style} to={game.href} aria-label={`Play ${game.title}`}>
      <BannerBody game={game} index={index} />
    </Link>
  );
}

export function LibraryView() {
  const count = LIBRARY_GAMES.length;
  return (
    <main className="lib-page">
      <div className="lib-glow lib-glow-a" aria-hidden="true" />
      <div className="lib-glow lib-glow-b" aria-hidden="true" />
      <div className="lib-wrap">
        <header className="lib-head">
          <span className="lib-eyebrow">
            <Gamepad2 className="size-4" aria-hidden />
            GAME NIGHT
          </span>
          <h1 className="lib-heading">
            Jake&apos;s <span>Game Library</span>
          </h1>
          <p className="lib-sub">
            {count} {count === 1 ? "game" : "games"} · Pick a banner to start playing
          </p>
        </header>

        <section className="lib-grid" aria-label="Games">
          {LIBRARY_GAMES.map((game, index) => (
            <Banner key={game.id} game={game} index={index} />
          ))}
          <div className="lib-banner lib-placeholder" aria-hidden="true">
            <span className="lib-placeholder-plus">+</span>
            <span className="lib-placeholder-text">More games coming</span>
          </div>
        </section>
      </div>
    </main>
  );
}
