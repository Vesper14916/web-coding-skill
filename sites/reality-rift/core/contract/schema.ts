/**
 * Content contract for The Reality Rift.
 *
 * Every piece of content has two faces: `paper` (the Editorial Research Desk, calm and
 * analytical) and `night` (the Cinematic Observer, the same idea as film, metaphor or a
 * dry joke). The rift reveals one face or the other at the same place on the screen.
 *
 * Rules: every object is strict, every string and list has an upper bound, non-empty text
 * is checked with a refinement (never a transform), and dataset rules live in one
 * superRefine. No imports from Node, the framework or React.
 */
import { z } from "zod";

export const CONTRACT_VERSION = "1.0.0";

const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => s.trim().length > 0, { message: "must not be blank" });

const id = z
  .string()
  .max(48)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: "kebab-case id" });

export const SectionId = z.enum(["think", "build", "experience", "questions"]);

export const NightKind = z.enum(["storyboard", "metaphor", "moodboard", "quip", "scene"]);

export const PaperFace = z
  .object({
    kicker: text(40),
    title: text(90),
    body: text(420),
    note: text(120).optional(),
  })
  .strict();

export const NightFace = z
  .object({
    kind: NightKind,
    kicker: text(40),
    title: text(90),
    body: text(420),
    /** Short stage directions for a storyboard or scene, read like a shot list. */
    shots: z.array(text(80)).max(4).optional(),
  })
  .strict();

export const Fold = z
  .object({
    id,
    section: SectionId,
    paper: PaperFace,
    night: NightFace,
    /** Maturity marker from the digital-garden idea. */
    maturity: z.enum(["seed", "growing", "evergreen"]).optional(),
  })
  .strict();

export const Section = z
  .object({
    id: SectionId,
    paperTitle: text(40),
    nightTitle: text(40),
    paperLede: text(200),
    nightLede: text(200),
  })
  .strict();

export const Hero = z
  .object({
    paperKicker: text(60),
    paperTitle: text(90),
    paperSubtitle: text(160),
    nightKicker: text(60),
    nightTitle: text(90),
    nightSubtitle: text(160),
  })
  .strict();

export const Thought = z
  .object({ id, paper: text(140), night: text(140) })
  .strict();

export const SiteContent = z
  .object({
    contractVersion: z.literal(CONTRACT_VERSION),
    hero: Hero,
    sections: z.array(Section).min(1).max(6),
    folds: z.array(Fold).min(1).max(40),
    thoughts: z.array(Thought).min(1).max(40),
    footer: z.object({ paper: text(80), night: text(80) }).strict(),
  })
  .strict()
  .superRefine((site, ctx) => {
    const seen = new Set<string>();
    for (const [i, f] of site.folds.entries()) {
      if (seen.has(f.id)) {
        ctx.addIssue({ code: "custom", path: ["folds", i, "id"], message: `duplicate id ${f.id}` });
      }
      seen.add(f.id);
    }
    const thoughtIds = new Set<string>();
    for (const [i, t] of site.thoughts.entries()) {
      if (thoughtIds.has(t.id)) {
        ctx.addIssue({ code: "custom", path: ["thoughts", i, "id"], message: `duplicate id ${t.id}` });
      }
      thoughtIds.add(t.id);
    }
    const sectionIds = new Set(site.sections.map((s) => s.id));
    if (sectionIds.size !== site.sections.length) {
      ctx.addIssue({ code: "custom", path: ["sections"], message: "duplicate section id" });
    }
    for (const [i, f] of site.folds.entries()) {
      if (!sectionIds.has(f.section)) {
        ctx.addIssue({
          code: "custom",
          path: ["folds", i, "section"],
          message: `section ${f.section} is not declared`,
        });
      }
    }
  });

export type SiteContent = z.infer<typeof SiteContent>;
export type Fold = z.infer<typeof Fold>;
export type Section = z.infer<typeof Section>;
export type Thought = z.infer<typeof Thought>;
export type Hero = z.infer<typeof Hero>;
export type SectionId = z.infer<typeof SectionId>;
