/**
 * Fixtures for the content contract. `minimal` is the smallest valid site; `invalid` holds
 * one broken variant per rule, each of which must be rejected.
 */
import { CONTRACT_VERSION } from "../contract/schema";

const face = { kicker: "K", title: "T", body: "B" };
const night = { kind: "quip" as const, kicker: "K", title: "T", body: "B" };

export const minimal = {
  contractVersion: CONTRACT_VERSION,
  hero: {
    paperKicker: "k",
    paperTitle: "t",
    paperSubtitle: "s",
    nightKicker: "k",
    nightTitle: "t",
    nightSubtitle: "s",
  },
  sections: [
    { id: "think", paperTitle: "Think", nightTitle: "Dream", paperLede: "l", nightLede: "l" },
  ],
  folds: [{ id: "one", section: "think", paper: face, night }],
  thoughts: [{ id: "a", paper: "p", night: "n" }],
  footer: { paper: "p", night: "n" },
};

type Mutator = (site: typeof minimal) => unknown;

const clone = (): typeof minimal => JSON.parse(JSON.stringify(minimal));
const make = (fn: Mutator) => {
  const s = clone();
  return fn(s) ?? s;
};

export const invalid: Record<string, unknown> = {
  extraField: make((s) => ({ ...s, extra: true })),
  blankTitle: make((s) => {
    s.folds[0].paper.title = "   ";
  }),
  tooLongBody: make((s) => {
    s.folds[0].paper.body = "x".repeat(421);
  }),
  badId: make((s) => {
    s.folds[0].id = "Not Kebab";
  }),
  duplicateFold: make((s) => {
    s.folds.push({ ...s.folds[0] });
  }),
  undeclaredSection: make((s) => {
    (s.folds[0] as { section: string }).section = "build";
  }),
  wrongVersion: make((s) => {
    (s as { contractVersion: string }).contractVersion = "0.0.0";
  }),
  unknownNightKind: make((s) => {
    (s.folds[0].night as { kind: string }).kind = "musical";
  }),
  duplicateThought: make((s) => {
    s.thoughts.push({ ...s.thoughts[0] });
  }),
  duplicateSection: make((s) => {
    s.sections.push({ ...s.sections[0] });
  }),
  noFolds: make((s) => {
    (s as { folds: unknown[] }).folds = [];
  }),
  noThoughts: make((s) => {
    (s as { thoughts: unknown[] }).thoughts = [];
  }),
  tooManyShots: make((s) => {
    (s.folds[0].night as { shots?: string[] }).shots = ["a", "b", "c", "d", "e"];
  }),
  tooLongThought: make((s) => {
    s.thoughts[0].paper = "x".repeat(141);
  }),
  tooLongHeroTitle: make((s) => {
    s.hero.paperTitle = "x".repeat(91);
  }),
  blankFooter: make((s) => {
    s.footer.night = " ";
  }),
  badMaturity: make((s) => {
    (s.folds[0] as { maturity?: string }).maturity = "ripe";
  }),
  unknownSection: make((s) => {
    (s.sections[0] as { id: string }).id = "gallery";
  }),
  ticketWithoutTicket: make((s) => {
    (s.folds[0].night as { kind: string }).kind = "ticket";
  }),
  ticketOnWrongKind: make((s) => {
    (s.folds[0].night as { ticket?: object }).ticket = { from: "a", to: "b", gate: "1", seat: "2" };
  }),
  tracklistWithoutTracks: make((s) => {
    (s.folds[0].night as { kind: string }).kind = "tracklist";
  }),
  tooLongBoardRow: make((s) => {
    (s.sections[0] as { board?: object[] }).board = [{ paper: "p", night: "x".repeat(29), status: "s" }];
  }),
  tooManyTags: make((s) => {
    (s.hero as { tags?: object[] }).tags = Array.from({ length: 13 }, () => ({ paper: "p", night: "n" }));
  }),
  tooLongStamp: make((s) => {
    (s.folds[0].paper as { stamp?: string }).stamp = "x".repeat(29);
  }),
};
