import type { Fold, SiteContent, Thought } from "@/core/contract/schema";

export type Face = "paper" | "night";

/**
 * One full page of the site, drawn as one face. Both layers render the same Spread with the
 * same geometry: every cell holds both faces stacked in one grid area, and the face that
 * does not belong to this layer is `visibility: hidden`, so the cell is as tall as the
 * longer face on both layers and the two layers line up exactly under the rift.
 */
export function Spread({
  site,
  face,
  thought,
  thoughtIndex,
  onNextThought,
  interactive,
}: {
  site: SiteContent;
  face: Face;
  thought: Thought;
  thoughtIndex: number;
  onNextThought: () => void;
  interactive: boolean;
}) {
  const tab = interactive ? 0 : -1;
  return (
    <div className={`spread spread--${face}`}>
      <header className="masthead">
        <Duo face={face} paper={<span>The Reality Rift · Vol. 01</span>} night={<span>REALITY RIFT // NIGHT EDITION</span>} />
        <Duo face={face} paper={<span>Think · Build · Experience</span>} night={<span>DREAM · STAGE · ATMOSPHERE</span>} />
      </header>

      <section className="hero" aria-labelledby={`hero-${face}`}>
        <Duo
          face={face}
          className="hero__inner"
          paper={
            <>
              <p className="kicker">{site.hero.paperKicker}</p>
              <h1 id={face === "paper" ? `hero-${face}` : undefined} className="hero__title">
                {site.hero.paperTitle}
              </h1>
              <p className="hero__sub">{site.hero.paperSubtitle}</p>
            </>
          }
          night={
            <>
              <p className="kicker">{site.hero.nightKicker}</p>
              <h1 id={face === "night" ? `hero-${face}` : undefined} className="hero__title" data-scramble>
                {site.hero.nightTitle}
              </h1>
              <p className="hero__sub">{site.hero.nightSubtitle}</p>
            </>
          }
        />
      </section>

      {site.sections.map((section, si) => (
        <section key={section.id} className={`section section--${section.id}`} aria-labelledby={`${face}-${section.id}`}>
          <Duo
            face={face}
            className="section__head"
            paper={
              <>
                <p className="section__num">§ {String(si + 1).padStart(2, "0")}</p>
                <h2 id={face === "paper" ? `${face}-${section.id}` : undefined}>{section.paperTitle}</h2>
                <p className="section__lede">{section.paperLede}</p>
              </>
            }
            night={
              <>
                <p className="section__num">REEL {String(si + 1).padStart(2, "0")}</p>
                <h2 id={face === "night" ? `${face}-${section.id}` : undefined}>{section.nightTitle}</h2>
                <p className="section__lede">{section.nightLede}</p>
              </>
            }
          />
          <div className="folds">
            {site.folds
              .filter((f) => f.section === section.id)
              .map((fold, i) => (
                <FoldCard key={fold.id} fold={fold} face={face} index={i} />
              ))}
          </div>
        </section>
      ))}

      <section className="thought" aria-labelledby={`${face}-thought`}>
        <Duo
          face={face}
          className="thought__inner"
          paper={
            <>
              <h2 id={face === "paper" ? `${face}-thought` : undefined} className="kicker">
                Random thought · {String(thoughtIndex + 1).padStart(2, "0")}
              </h2>
              <blockquote className="thought__text" aria-live={face === "paper" ? "polite" : undefined}>
                {thought.paper}
              </blockquote>
            </>
          }
          night={
            <>
              <h2 id={face === "night" ? `${face}-thought` : undefined} className="kicker">
                TRANSMISSION {String(thoughtIndex + 1).padStart(2, "0")}
              </h2>
              <blockquote className="thought__text" aria-live={face === "night" ? "polite" : undefined}>
                {thought.night}
              </blockquote>
            </>
          }
        />
        <button type="button" className="thought__btn" onClick={onNextThought} tabIndex={tab}>
          {face === "paper" ? "Another thought" : "Next transmission"}
        </button>
      </section>

      <footer className="footer">
        <Duo face={face} paper={<p>{site.footer.paper}</p>} night={<p>{site.footer.night}</p>} />
        <p className="footer__meta">A public persona. No trackers, no accounts, nothing about where I am.</p>
      </footer>
    </div>
  );
}

function FoldCard({ fold, face, index }: { fold: Fold; face: Face; index: number }) {
  return (
    <article className={`fold fold--${fold.night.kind}`} data-fold={fold.id} style={{ ["--i" as string]: index }}>
      <Duo
        face={face}
        className="fold__inner"
        paper={
          <>
            <p className="kicker">{fold.paper.kicker}</p>
            <h3 className="fold__title">{fold.paper.title}</h3>
            <p className="fold__body">{fold.paper.body}</p>
            {fold.paper.note ? <p className="fold__note">{fold.paper.note}</p> : null}
            {fold.maturity ? <p className={`maturity maturity--${fold.maturity}`}>{fold.maturity}</p> : null}
          </>
        }
        night={
          <>
            <p className="kicker">
              <span className="badge">{fold.night.kind}</span> {fold.night.kicker}
            </p>
            <h3 className="fold__title" data-scramble>
              {fold.night.title}
            </h3>
            <p className="fold__body">{fold.night.body}</p>
            {fold.night.shots ? (
              <ol className="shots">
                {fold.night.shots.map((s, i) => (
                  <li key={i}>
                    <span className="shots__n">SHOT {i + 1}</span> {s}
                  </li>
                ))}
              </ol>
            ) : null}
          </>
        }
      />
    </article>
  );
}

/** Both faces in one grid cell; the other layer's face is hidden but keeps its size. */
function Duo({
  face,
  paper,
  night,
  className,
}: {
  face: Face;
  paper: React.ReactNode;
  night: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`duo ${className ?? ""}`}>
      <div className="duo__face duo__face--paper" aria-hidden={face !== "paper" || undefined}>
        {paper}
      </div>
      <div className="duo__face duo__face--night" aria-hidden={face !== "night" || undefined}>
        {night}
      </div>
    </div>
  );
}
