/**
 * Fixtures for the content contract, version 2. `minimalV2` is the smallest valid site: one
 * desk page, one night feature page, one group, one thought. `invalidV2` holds one broken
 * variant per rule, each of which must be rejected.
 */
import type { z } from "zod";
import { CONTRACT_VERSION, type SiteContent } from "../contract/schema-v2";

/** The input shape of a v2 site: lets the fixtures break it on purpose and still type-check. */
type SiteInput = z.input<typeof SiteContent>;

export const minimalV2: SiteInput = {
  contractVersion: CONTRACT_VERSION,
  desk: { kicker: "k", title: "t", subtitle: "s" },
  night: { kicker: "k", title: "t", subtitle: "s" },
  about: {
    short: "s",
    title: "t",
    desk: { title: "t", paragraphs: ["p"] },
    night: { title: "t", paragraphs: ["p"] },
    tags: { desk: ["Method"], night: ["Travel"] },
  },
  groups: [{ id: "frames", title: "t", blurb: "b" }],
  pages: [
    {
      slug: "markets",
      world: "desk",
      title: "t",
      kicker: "k",
      reel: "r",
      intro: "i",
      sections: [{ id: "overview", title: "t", kind: "cards", items: [{ title: "t", body: "b" }] }],
    },
    {
      slug: "travel",
      world: "night",
      feature: true,
      title: "t",
      kicker: "k",
      reel: "r",
      intro: "i",
      sections: [
        {
          id: "departures",
          title: "t",
          kind: "board",
          items: [{ title: "TOKYO", status: "LANDED", body: "b" }],
        },
      ],
    },
  ],
  thoughts: [{ id: "one", text: "t" }],
  now: { title: "t", items: ["i"] },
  footer: "f",
};

const clone = (): SiteInput => structuredClone(minimalV2);

export const invalidV2: Record<string, unknown> = {
  duplicateSlug: (() => {
    const s = clone();
    s.pages[1].slug = "markets";
    return s;
  })(),
  noFeaturePage: (() => {
    const s = clone();
    delete s.pages[1].feature;
    s.pages[1].group = "frames"; // a night page that is not the feature needs a group
    return s;
  })(),
  twoFeaturePages: (() => {
    const s = clone();
    s.pages.push({ ...s.pages[1], slug: "travel-two" });
    return s;
  })(),
  featureOnDesk: (() => {
    const s = clone();
    s.pages[0].feature = true;
    delete s.pages[1].feature;
    s.pages[1].group = "frames";
    return s;
  })(),
  nightPageWithoutGroup: (() => {
    const s = clone();
    s.pages.push({ ...s.pages[1], slug: "extra", feature: undefined, group: undefined });
    return s;
  })(),
  deskPageWithGroup: (() => {
    const s = clone();
    s.pages[0].group = "frames";
    return s;
  })(),
  undeclaredGroup: (() => {
    const s = clone();
    s.pages.push({ ...s.pages[1], slug: "extra", feature: undefined, group: "mind" });
    return s;
  })(),
  boardItemWithoutStatus: (() => {
    const s = clone();
    delete s.pages[1].sections[0].items[0].status;
    return s;
  })(),
  boardDestinationTooLong: (() => {
    const s = clone();
    s.pages[1].sections[0].items[0].title = "x".repeat(29);
    return s;
  })(),
  gallerySectionWithoutGallery: (() => {
    const s = clone();
    s.pages[0].sections.push({ id: "photos", title: "t", kind: "gallery", items: [] });
    return s;
  })(),
  nonGallerySectionWithGallery: (() => {
    const s = clone();
    s.pages[0].sections[0] = { ...s.pages[0].sections[0], gallery: "travel" };
    return s;
  })(),
  emptyNonGallerySection: (() => {
    const s = clone();
    s.pages[0].sections[0].items = [];
    return s;
  })(),
  duplicateSectionId: (() => {
    const s = clone();
    s.pages[0].sections.push({ ...s.pages[0].sections[0] });
    return s;
  })(),
  wrongContractVersion: (() => {
    const s = clone();
    (s as { contractVersion: string }).contractVersion = "1.0.0";
    return s;
  })(),
  extraField: (() => {
    const s = clone();
    return { ...s, extra: true };
  })(),
  blankTitle: (() => {
    const s = clone();
    s.pages[0].title = "   ";
    return s;
  })(),
};
