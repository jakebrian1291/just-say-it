import type { CSSProperties, ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Clock } from "lucide-react";
import { LIBRARY_GAMES, type LibraryGame } from "@/lib/game/library";

function JustSayItArt() {
  return (
    <div className="lib-art lib-art-jsi" aria-hidden="true">
      <div className="lib-jsi-screen">
        <img src="/library/just-say-it-lobby.webp" alt="" loading="lazy" />
      </div>
    </div>
  );
}

function BibleJeopardyArt() {
  const cats = ["Church History", "Painted & Carved", "Bible or The Chosen?"];
  const values = ["200", "400", "600", "800", "1000"];
  return (
    <div className="lib-art lib-art-bj" aria-hidden="true">
      <div className="lib-bj-board">
        {cats.map((cat, col) => (
          <div key={cat} className="lib-bj-col">
            <span className="lib-bj-cat">{cat}</span>
            {values.slice(col === 1 ? 1 : 0, col === 1 ? 4 : 3).map((val, i) => (
              <span key={i} className="lib-bj-cell">
                {val}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function HotSeatArt() {
  return (
    <div className="lib-art lib-art-hs" aria-hidden="true">
      <span className="lib-hs-glow" />
      <span className="lib-hs-flame lib-hs-flame-back">&#128293;</span>
      <span className="lib-hs-flame lib-hs-flame-main">&#128293;</span>
      <span className="lib-hs-flame lib-hs-flame-small">&#128293;</span>
      <span className="lib-hs-ember lib-hs-ember-a" />
      <span className="lib-hs-ember lib-hs-ember-b" />
      <span className="lib-hs-ember lib-hs-ember-c" />
    </div>
  );
}

function FishbowlArt() {
  return (
    <div className="lib-art lib-art-fb" aria-hidden="true">
      <span className="lib-fb-rays" />
      <img className="lib-fb-bowl" src="/library/fishbowl-bowl.webp" alt="" loading="lazy" />
      <span className="lib-fb-bubble lib-fb-bubble-a" />
      <span className="lib-fb-bubble lib-fb-bubble-b" />
      <span className="lib-fb-bubble lib-fb-bubble-c" />
    </div>
  );
}

function JustUsArt() {
  return (
    <div className="lib-art lib-art-ju" aria-hidden="true">
      <span className="lib-ju-neon">&#9829;</span>
      <span className="lib-ju-neon lib-ju-neon-2">&#9825;</span>
      <span className="lib-ju-card lib-ju-card-2">Read My Mind</span>
      <span className="lib-ju-card">Most Likely</span>
    </div>
  );
}

function GenericArt() {
  return (
    <div className="lib-art lib-art-generic" aria-hidden="true">
      <span className="lib-ring lib-ring-a" />
      <span className="lib-ring lib-ring-b" />
    </div>
  );
}

const ART: Record<LibraryGame["art"], () => ReactNode> = {
  "just-say-it": JustSayItArt,
  "bible-jeopardy": BibleJeopardyArt,
  "hot-seat": HotSeatArt,
  fishbowl: FishbowlArt,
  "just-us": JustUsArt,
  generic: GenericArt,
};

function BannerBody({ game, index }: { game: LibraryGame; index: number }) {
  const Art = ART[game.art] ?? GenericArt;
  const live = Boolean(game.href);
  return (
    <>
      <div className="lib-banner-copy">
        <span className="lib-kicker">
          <span className="lib-kicker-num">{String(index + 1).padStart(2, "0")}</span>
          <span className="lib-kicker-text">{game.kicker}</span>
        </span>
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
            Play now
            <ArrowRight className="lib-cta-icon" aria-hidden />
          </span>
        ) : (
          <span className="lib-cta lib-cta-soon">
            <Clock className="lib-cta-icon" aria-hidden />
            Coming soon
          </span>
        )}
      </div>
      <Art />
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
      <div className="lib-backdrop" aria-hidden="true" />
      <div className="lib-wrap">
        <header className="lib-head">
          <span className="lib-eyebrow">
            <span className="lib-eyebrow-line" aria-hidden="true" />
            Game Night Collection
            <span className="lib-eyebrow-line" aria-hidden="true" />
          </span>
          <h1 className="lib-heading">
            Supe <em>Party Pack</em>
          </h1>
          <p className="lib-sub">
            {count} {count === 1 ? "game" : "games"} &middot; Choose a banner to start playing
          </p>
        </header>

        <section className="lib-grid" aria-label="Games">
          {LIBRARY_GAMES.map((game, index) => (
            <Banner key={game.id} game={game} index={index} />
          ))}
          <div className="lib-placeholder" aria-hidden="true">
            <span className="lib-placeholder-plus">+</span>
            <span className="lib-placeholder-text">More games coming</span>
          </div>
        </section>
      </div>
    </main>
  );
}
