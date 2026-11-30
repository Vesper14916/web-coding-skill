import Link from "next/link";
import type { Item, Page, Section, SiteContent, World } from "@/core/contract/schema-v2";
import type { Photo } from "@/core/contract/photos";
import "./page.css";

type Props = { page: Page; site: SiteContent; photos: readonly Photo[] };

const CROSS: Record<World, { href: string; label: string }> = {
  desk: { href: "/?side=night", label: "Cross to the night →" },
  night: { href: "/?side=desk", label: "← Cross to the desk" },
};

export function PageView({ page, site, photos }: Props) {
  const cross = CROSS[page.world];
  const more = site.pages.filter((p) => p.world === page.world && p.slug !== page.slug);
  return (
    <div className={"page page--" + page.world}>
      <nav className="pg-topbar" aria-label="Site">
        <Link href="/" className="pg-link">
          ← The Rift
        </Link>
        <Link href={cross.href} className="pg-link pg-link--cross">
          {cross.label}
        </Link>
      </nav>

      <main className="pg-main">
        <header className="pg-head">
          <p className="pg-kicker">{page.kicker}</p>
          <h1 className="pg-title">{page.title}</h1>
          <p className="pg-intro">{page.intro}</p>
        </header>

        <nav className="pg-toc" aria-label="On this page">
          <p className="pg-toc__label">On this page</p>
          <ol className="pg-toc__list">
            {page.sections.map((s) => (
              <li key={s.id}>
                <a href={"#" + s.id} className="pg-link">
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {page.sections.map((s) => (
          <SectionView key={s.id} section={s} photos={photos} />
        ))}

        <section className="pg-more" aria-labelledby="pg-more-title">
          <h2 id="pg-more-title" className="pg-section-title">
            More from this side
          </h2>
          <ul className="pg-more__list">
            {more.map((p) => (
              <li key={p.slug} className="pg-more__item">
                <h3 className="pg-more__title">
                  <Link href={"/" + p.world + "/" + p.slug} className="pg-link">
                    {p.title}
                  </Link>
                </h3>
                <p className="pg-more__reel">{p.reel}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="pg-foot">
        <p>{site.footer}</p>
      </footer>
    </div>
  );
}

function SectionView({ section, photos }: { section: Section; photos: readonly Photo[] }) {
  const titleId = section.id + "-title";
  return (
    <section id={section.id} aria-labelledby={titleId} className={"pg-section pg-section--" + section.kind}>
      <h2 id={titleId} className="pg-section-title">
        {section.title}
      </h2>
      {section.lede && <p className="pg-section-lede">{section.lede}</p>}
      <SectionItems section={section} photos={photos} />
    </section>
  );
}

function SectionItems({ section, photos }: { section: Section; photos: readonly Photo[] }) {
  const items = section.items;
  switch (section.kind) {
    case "cards":
      return <Cards items={items} />;
    case "list":
      return <List items={items} />;
    case "prose":
      return <Prose items={items} />;
    case "models":
      return <Models items={items} />;
    case "seeds":
      return <Seeds items={items} />;
    case "shelf":
      return <Shelf items={items} />;
    case "board":
      return <Board items={items} />;
    case "route":
      return <Route items={items} />;
    case "gallery":
      return <Gallery gallery={section.gallery} photos={photos} />;
  }
}

function Maturity({ value }: { value: Item["maturity"] }) {
  if (!value) return null;
  return <span className={"pg-badge pg-badge--" + value}>{value}</span>;
}

function Cards({ items }: { items: Item[] }) {
  return (
    <ul className="pg-cards">
      {items.map((it, i) => (
        <li key={i} className="pg-card">
          {it.kicker && <p className="pg-kicker pg-kicker--small">{it.kicker}</p>}
          <h3 className="pg-card__title">{it.title}</h3>
          <Maturity value={it.maturity} />
          {it.body && <p className="pg-card__body">{it.body}</p>}
          {it.points && (
            <ul className="pg-card__points">
              {it.points.map((p, j) => (
                <li key={j}>{p}</li>
              ))}
            </ul>
          )}
          {it.note && <p className="pg-card__note">{it.note}</p>}
        </li>
      ))}
    </ul>
  );
}

function List({ items }: { items: Item[] }) {
  return (
    <ul className="pg-list">
      {items.map((it, i) => (
        <li key={i} className="pg-list__item">
          <span className="pg-list__title">{it.title}</span>
          {it.body && <p className="pg-list__body">{it.body}</p>}
        </li>
      ))}
    </ul>
  );
}

function Prose({ items }: { items: Item[] }) {
  return (
    <div className="pg-prose">
      {items.map((it, i) => (
        <div key={i} className="pg-prose__block">
          <h3 className="pg-prose__title">{it.title}</h3>
          {it.body && <p>{it.body}</p>}
        </div>
      ))}
    </div>
  );
}

function Models({ items }: { items: Item[] }) {
  return (
    <ul className="pg-cards">
      {items.map((it, i) => (
        <li key={i} className="pg-card pg-card--model">
          <h3 className="pg-card__title">{it.title}</h3>
          {it.body && <p className="pg-card__body">{it.body}</p>}
          {it.uses && <p className="pg-model__uses">Use for: {it.uses}</p>}
        </li>
      ))}
    </ul>
  );
}

function Seeds({ items }: { items: Item[] }) {
  return (
    <ul className="pg-seeds">
      {items.map((it, i) => (
        <li key={i} className="pg-seed">
          <div className="pg-seed__head">
            <Maturity value={it.maturity} />
            <h3 className="pg-seed__title">{it.title}</h3>
          </div>
          {it.body && <p className="pg-seed__question">{it.body}</p>}
        </li>
      ))}
    </ul>
  );
}

function Shelf({ items }: { items: Item[] }) {
  return (
    <ul className="pg-shelf">
      {items.map((it, i) => (
        <li key={i} className="pg-shelf__item">
          <div className="pg-spine">
            <h3 className="pg-spine__title">{it.title}</h3>
          </div>
          {it.body && <p className="pg-shelf__body">{it.body}</p>}
        </li>
      ))}
    </ul>
  );
}

function Board({ items }: { items: Item[] }) {
  return (
    <div className="pg-board">
      <div className="pg-board__head">
        <span>Departures</span>
        <span>Status</span>
      </div>
      <ul className="pg-board__rows">
        {items.map((it, i) => {
          const status = it.status ?? "";
          const last = /^last/i.test(status);
          return (
            <li key={i} className="pg-board__row">
              <div className="pg-board__line">
                <h3 className="pg-board__dest">
                  <Flaps text={it.title} />
                  <span className="sr-only">{it.title}</span>
                </h3>
                <span className={"pg-board__status " + (last ? "is-last" : "is-go")}>{status}</span>
              </div>
              {it.body && <p className="pg-board__body">{it.body}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Flaps({ text }: { text: string }) {
  return (
    <span className="pg-flaps" aria-hidden="true">
      {text.split(" ").map((word, w) => (
        <span key={w} className="pg-flap-word">
          {Array.from(word).map((ch, c) => (
            <span key={c} className="pg-flap">
              {ch}
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}

function Route({ items }: { items: Item[] }) {
  return (
    <ol className="pg-route">
      {items.map((it, i) => (
        <li key={i} className="pg-route__stop">
          <article className="pg-note">
            {it.kicker && <p className="pg-note__kicker">{it.kicker}</p>}
            <h3 className="pg-note__title">{it.title}</h3>
            {it.body && <p className="pg-note__body">{it.body}</p>}
            {it.stamp && <p className="pg-stamp">{it.stamp}</p>}
            {it.ticket && (
              <div className="pg-ticket">
                <div className="pg-ticket__main">
                  <div className="pg-ticket__cell">
                    <span className="pg-ticket__label">From</span>
                    <span className="pg-ticket__value">{it.ticket.from}</span>
                  </div>
                  <span className="pg-ticket__arrow" aria-hidden="true">
                    →
                  </span>
                  <div className="pg-ticket__cell">
                    <span className="pg-ticket__label">To</span>
                    <span className="pg-ticket__value">{it.ticket.to}</span>
                  </div>
                </div>
                <div className="pg-ticket__meta">
                  <div className="pg-ticket__cell">
                    <span className="pg-ticket__label">Gate</span>
                    <span className="pg-ticket__value">{it.ticket.gate}</span>
                  </div>
                  <div className="pg-ticket__cell">
                    <span className="pg-ticket__label">Seat</span>
                    <span className="pg-ticket__value">{it.ticket.seat}</span>
                  </div>
                </div>
                <div className="pg-ticket__barcode" aria-hidden="true" />
              </div>
            )}
          </article>
        </li>
      ))}
    </ol>
  );
}

function Gallery({ gallery, photos }: { gallery: Section["gallery"]; photos: readonly Photo[] }) {
  const shown = photos.filter((p) => p.gallery === gallery);
  if (shown.length === 0) {
    return (
      <ul className="pg-gallery">
        {[0, 1, 2].map((i) => (
          <li key={i}>
            <figure className="pg-frame pg-frame--empty">
              <div className="pg-frame__blank" aria-hidden="true" />
              <figcaption className="pg-frame__caption">Photo to come</figcaption>
            </figure>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="pg-gallery">
      {shown.map((p) => (
        <li key={p.file}>
          <figure className="pg-frame">
            {/* Photos are static files in public/photos/; next/image would add a loader we do not use. */}
            {/* eslint-disable-next-line @next/next/no-img-element -- owner photos are plain static files; next/image needs known sizes we do not have yet */}
            <img src={"/photos/" + p.file} alt={p.alt} loading="lazy" className="pg-frame__img" />
            <figcaption className="pg-frame__caption">{p.caption}</figcaption>
          </figure>
        </li>
      ))}
    </ul>
  );
}
