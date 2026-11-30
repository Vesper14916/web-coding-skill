/**
 * Content contract for The Reality Rift, version 2.
 *
 * Two worlds share the home page, split by the rift: the Desk (left, warm paper: the
 * rational, everyday side) and the Night (right, black and neon: the emotional, wild side).
 * Each world lists "reels", entry cards; each reel opens its own page. A page holds
 * sections; a section holds items and says how they are drawn (`kind`). Sections are never
 * pages of their own.
 *
 * Rules: every object is strict, every string and list has an upper bound, non-empty text
 * is checked with a refinement (never a transform), and dataset rules live in superRefine.
 * No imports from Node, the framework or React.
 */
import { z } from "zod";

export const CONTRACT_VERSION = "2.0.0";

const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => s.trim().length > 0, { message: "must not be blank" });

const id = z
  .string()
  .max(48)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: "kebab-case id" });

export const World = z.enum(["desk", "night"]);
export const Maturity = z.enum(["seed", "growing", "evergreen"]);

/** Photo galleries; photos themselves live in data/photos.json (see photos.ts). */
export const GalleryId = z.enum([
  "travel",
  "light-shadow",
  "cities-atmosphere",
  "nature-scale",
  "quiet-moments",
  "other-worlds",
]);

/** Night groups on the home page; they only organise the reels, every reel is a page. */
export const GroupId = z.enum(["frames", "mind"]);

export const SectionKind = z.enum([
  "cards", // a grid of short cards
  "board", // a departures board: title = destination, status, body = the intention
  "route", // field notes along a route, with stamps and boarding passes
  "models", // thinking tools: title, body, `uses` = where it applies
  "seeds", // essay seeds with a maturity marker
  "shelf", // book spines; body appears on hover/focus
  "list", // plain bullet points (title only, body optional)
  "gallery", // photos from data/photos.json, or empty frames until there are some
  "prose", // paragraphs (each item's body is a paragraph; title optional heading)
]);

export const Ticket = z
  .object({ from: text(32), to: text(32), gate: text(12), seat: text(16) })
  .strict();

export const Item = z
  .object({
    /** A heading, or the whole sentence of a list item. */
    title: text(200),
    kicker: text(48).optional(),
    body: text(600).optional(),
    note: text(160).optional(),
    maturity: Maturity.optional(),
    /** A passport stamp (route items). */
    stamp: text(28).optional(),
    /** A boarding pass (route items). */
    ticket: Ticket.optional(),
    /** Board status (board items). */
    status: text(22).optional(),
    /** Where a model applies (model items). */
    uses: text(90).optional(),
    /** Short bullet points under the body. */
    points: z.array(text(160)).max(8).optional(),
  })
  .strict();

export const Section = z
  .object({
    id,
    title: text(60),
    lede: text(400).optional(),
    kind: SectionKind,
    gallery: GalleryId.optional(),
    items: z.array(Item).max(30),
  })
  .strict()
  .superRefine((s, ctx) => {
    if (s.kind === "gallery" && !s.gallery) {
      ctx.addIssue({ code: "custom", path: ["gallery"], message: "a gallery section names its gallery" });
    }
    if (s.kind !== "gallery" && s.gallery) {
      ctx.addIssue({ code: "custom", path: ["gallery"], message: "only a gallery section names a gallery" });
    }
    if (s.kind !== "gallery" && s.items.length === 0) {
      ctx.addIssue({ code: "custom", path: ["items"], message: "a section needs at least one item" });
    }
    if (s.kind === "board") {
      s.items.forEach((it, i) => {
        if (!it.status) ctx.addIssue({ code: "custom", path: ["items", i, "status"], message: "a board row needs a status" });
        if (it.title.length > 28) ctx.addIssue({ code: "custom", path: ["items", i, "title"], message: "a destination fits 28 characters" });
      });
    }
  });

export const Page = z
  .object({
    slug: id,
    world: World,
    /** Night pages sit in a group on the home page. */
    group: GroupId.optional(),
    /** The one feature page (travel) gets the large entry on the home page. */
    feature: z.boolean().optional(),
    title: text(40),
    kicker: text(60),
    /** The reel: one or two lines on the home page entry. */
    reel: text(180),
    /** The opening paragraph of the page. */
    intro: text(700),
    sections: z.array(Section).min(1).max(10),
  })
  .strict();

export const Group = z
  .object({ id: GroupId, title: text(30), blurb: text(140) })
  .strict();

export const PaneHead = z
  .object({ kicker: text(60), title: text(90), subtitle: text(200) })
  .strict();

export const About = z
  .object({
    /** The line inside the rift window on the home page. */
    short: text(160),
    title: text(60),
    desk: z.object({ title: text(40), paragraphs: z.array(text(600)).min(1).max(6) }).strict(),
    night: z.object({ title: text(40), paragraphs: z.array(text(600)).min(1).max(6) }).strict(),
    tags: z.object({ desk: z.array(text(28)).max(8), night: z.array(text(28)).max(12) }).strict(),
  })
  .strict();

export const Thought = z.object({ id, text: text(160) }).strict();

export const SiteContent = z
  .object({
    contractVersion: z.literal(CONTRACT_VERSION),
    desk: PaneHead,
    night: PaneHead,
    about: About,
    groups: z.array(Group).min(1).max(6),
    pages: z.array(Page).min(1).max(24),
    thoughts: z.array(Thought).min(1).max(40),
    now: z.object({ title: text(40), items: z.array(text(140)).min(1).max(6) }).strict(),
    footer: text(120),
  })
  .strict()
  .superRefine((site, ctx) => {
    const slugs = new Set<string>();
    let features = 0;
    const groupIds = new Set(site.groups.map((g) => g.id));
    if (groupIds.size !== site.groups.length) {
      ctx.addIssue({ code: "custom", path: ["groups"], message: "duplicate group id" });
    }
    site.pages.forEach((p, i) => {
      if (slugs.has(p.slug)) ctx.addIssue({ code: "custom", path: ["pages", i, "slug"], message: `duplicate slug ${p.slug}` });
      slugs.add(p.slug);
      if (p.feature) {
        features++;
        if (p.world !== "night") ctx.addIssue({ code: "custom", path: ["pages", i, "feature"], message: "the feature page is on the night side" });
      }
      if (p.world === "night" && !p.feature && !p.group) {
        ctx.addIssue({ code: "custom", path: ["pages", i, "group"], message: "a night page sits in a group" });
      }
      if (p.group && !groupIds.has(p.group)) {
        ctx.addIssue({ code: "custom", path: ["pages", i, "group"], message: `group ${p.group} is not declared` });
      }
      if (p.world === "desk" && p.group) {
        ctx.addIssue({ code: "custom", path: ["pages", i, "group"], message: "desk pages have no group" });
      }
      const sectionIds = new Set<string>();
      p.sections.forEach((s, j) => {
        if (sectionIds.has(s.id)) ctx.addIssue({ code: "custom", path: ["pages", i, "sections", j, "id"], message: `duplicate section id ${s.id}` });
        sectionIds.add(s.id);
      });
    });
    if (features !== 1) ctx.addIssue({ code: "custom", path: ["pages"], message: "exactly one feature page" });
    const thoughtIds = new Set<string>();
    site.thoughts.forEach((t, i) => {
      if (thoughtIds.has(t.id)) ctx.addIssue({ code: "custom", path: ["thoughts", i, "id"], message: `duplicate id ${t.id}` });
      thoughtIds.add(t.id);
    });
  });

export type SiteContent = z.infer<typeof SiteContent>;
export type Page = z.infer<typeof Page>;
export type Section = z.infer<typeof Section>;
export type Item = z.infer<typeof Item>;
export type Group = z.infer<typeof Group>;
export type Thought = z.infer<typeof Thought>;
export type World = z.infer<typeof World>;
export type GalleryId = z.infer<typeof GalleryId>;
export type PaneHead = z.infer<typeof PaneHead>;
export type About = z.infer<typeof About>;
