import type { Metadata } from "next";
import Link from "next/link";
import { getSiteV2 } from "@/server/dal/content-v2";
import "@/ui/page/page.css";

export const metadata: Metadata = {
  title: "About · The Reality Rift",
};

export default function AboutPage() {
  const site = getSiteV2();
  const { about } = site;
  return (
    <div className="about">
      <nav className="about__bar" aria-label="Site">
        <Link href="/" className="pg-link">
          ← The Rift
        </Link>
      </nav>
      <main>
        <header className="about__head">
          <h1 className="about__title">{about.title}</h1>
          <p className="about__lede">{about.short}</p>
        </header>
        <div className="about__halves">
          <section className="about__half about__half--desk" aria-labelledby="about-desk">
            <h2 id="about-desk" className="about__half-title">
              {about.desk.title}
            </h2>
            {about.desk.paragraphs.map((p, i) => (
              <p key={i} className="about__text">
                {p}
              </p>
            ))}
            <ul className="about__tags" aria-label="Desk tags">
              {about.tags.desk.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </section>
          <section className="about__half about__half--night" aria-labelledby="about-night">
            <h2 id="about-night" className="about__half-title">
              {about.night.title}
            </h2>
            {about.night.paragraphs.map((p, i) => (
              <p key={i} className="about__text">
                {p}
              </p>
            ))}
            <ul className="about__tags" aria-label="Night tags">
              {about.tags.night.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </section>
        </div>
      </main>
      <footer className="about__foot">
        <p>{site.footer}</p>
      </footer>
    </div>
  );
}
