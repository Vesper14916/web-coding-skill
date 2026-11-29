import { getSiteContent } from "@/server/dal/content";

// P0 walking skeleton: renders the hero through the data access layer.
export default function Home() {
  const site = getSiteContent();
  return (
    <main>
      <p>{site.hero.paperKicker}</p>
      <h1>{site.hero.paperTitle}</h1>
      <p>{site.hero.paperSubtitle}</p>
    </main>
  );
}
