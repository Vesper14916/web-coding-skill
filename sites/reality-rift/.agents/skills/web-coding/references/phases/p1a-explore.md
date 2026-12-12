# P1a Explore

## Purpose

Find the look of the site cheaply, before anything is built to last. Build two or three
**static visual directions** in parallel on the real copy and the P0 fixtures, each on its
own preview branch, and let the owner pick one on their phone and a desktop. Owners change
their minds once they see a running page (Atlas redid its UI five times while the contract
stayed the same), so P1a makes the first round of that cheap and keeps it out of `main`.
Nothing here is hardened; the only rules are the strict-zone basics: no secrets and no real
personal data.

## Inputs

- P0 gate passed: `SPEC.md` with confirmed acceptance criteria and taste notes, contract
  and fixtures, DAL with the fixture implementation, CI green, preview deploys working.
- The owner's taste notes: for now the taste section of `SPEC.md` (a cross-project taste
  profile comes later).

## Steps

1. **Decide whether P1a runs.** Mark the phase waived (`- [-]` on G-P1A-01, with a dated
   reason under `## Decisions`) when the site is a plain tool whose look nobody will judge,
   or when the owner brings a reference design (a mock-up, a site to match, a brand
   guide). Then go to P1b with that reference.
2. **Write the brief** once, for all directions: goal and audience from `SPEC.md`, the
   pages to show (the home page and the one page that matters most is enough), the real
   copy, the fixtures to render, and the owner's taste notes in their own words.
3. **Choose the directions and their axes.** Two or three directions that differ on stated
   axes: layout (grid, columns, single column, sidebar), typography (families, scale,
   weight), colour (palette, light or dark, contrast style) and density (spacious or
   compact). Start from the taste notes, and make **one direction deliberately outside
   them**, so the owner sees an option they would not have named. Write each direction as
   three lines: its name, where it sits on each axis, and why it might suit this site.
4. **Build in parallel**, one agent per direction where the environment allows it
   (subagents or separate sessions), each on its own branch `explore/<direction>` cut from
   `main`:
   - static pages only: render fixtures through the DAL or inline the copy; no new data
     code, no forms that send anything, no auth;
   - the direction's tokens (colours, type scale, spacing) in one place, so the chosen one
     can be lifted into P1b;
   - no UI kit unless the direction is about one; templates carry no visual opinion;
   - phone and desktop layouts both, since the owner judges on both.
5. **Use the optional helper if installed.** With the owner's yes, invoke the optional
   `frontend-design` helper skill (e.g. `frontend-design:frontend-design` in Claude Code;
   see [../adapters/frontend-design.md](../adapters/frontend-design.md)) for each direction.
   Without it, say so in one line and use the same two-pass method inline:
   - *Pass 1, plan:* before any code, write a short design plan: theme, audience, main
     task, four to six colours with contrast checked, at most two type families, the
     spacing scale, an ASCII wireframe per page, three design principles in the owner's
     words. Compare the plan with the brief and with stock AI looks (generic SaaS card
     grids, gradient blobs, glassmorphism by default, all-caps eyebrow labels, the same
     hero on every site) and change anything that reads as a default.
   - *Pass 2, code:* build to the plan; then look at phone and desktop screenshots, critique
     them against the brief, and fix the three weakest points.
6. **Open one draft PR per direction**, titled `P1a: explore <direction> (do not merge)`.
   The description holds the three-line direction, the preview URL, and the axes. CI runs
   on it as on any PR (the secret scan matters here).
7. **Screenshots stay out of git.** Take phone and desktop screenshots headlessly (see
   [../e2e/README.md](../e2e/README.md)), compress them, and share them as CI artifacts or
   PR comments. Never commit screenshots or exploration folders.
8. **Show the owner.** Send the preview links together, in the owner's language, with one
   plain question: "Open each link on your phone and on a computer. Which one feels right
   for this site, and what do you like or dislike in each?" Do not explain tokens or
   frameworks.
9. **Record the pick.** Under `## Decisions`: the chosen direction, the owner's own words
   about each direction, and what they want changed. Add lasting likes and dislikes to the
   taste notes in `SPEC.md`. If none fits, run one more round with the feedback written at
   the top of the new brief; do not start P1b on a direction the owner did not choose.
10. **Close the exploration PRs without merging.** Note each closed PR under
    `## Decisions`. Delete the branches if the environment allows it; otherwise leave them
    closed. P1b starts from a fresh branch off `main` and copies in only what it keeps
    (tokens, layout ideas), as new code that is reviewed like any other.

## Outputs

- Two or three closed draft PRs, one per direction, each with a preview URL and its
  direction lines.
- Compressed screenshots as CI artifacts or PR comments (not in git).
- The owner's pick and words under `## Decisions`; taste notes updated in `SPEC.md`.

## Pitfalls to load

Pitfall entries use phase `P1` for both P1a and P1b:

```
node .agents/skills/web-coding/scripts/pitfalls.mjs query --category <c> --phase P1a --stack <s1,s2> .web-coding
```

In P1a only the entries about secrets, real data and screenshots apply; leave the rest for
P1b. Topics: [../pitfalls/frontend.md](../pitfalls/frontend.md) (fonts in screenshots,
contrast), [../pitfalls/deploy.md](../pitfalls/deploy.md) (large images in the repository,
preview URLs), [../pitfalls/e2e-headless.md](../pitfalls/e2e-headless.md) (screenshots in
headless containers).

## Category notes

- **showcase**: P1a matters most here; the look is the product. Three directions are
  worth it. Include the owner's reference sites in the brief.
- **content**: show a list page and an item page with a long real item; reading comfort
  (line length, type size) is part of each direction.
- **utility**: usually waived (`[-]`, "plain tool"). If the owner cares about the look, two
  directions of the main screen are enough.
- **data-app**: show the main view with the `typical` and `large` fixtures; density is the
  axis that matters most. `personal-system`: the owner checks it on the phone first.
- **trait `ai`**: P1a runs after the P2 spike; show a recorded streamed answer from the
  spike fixtures, not a live model call.

## Gate

- [ ] **G-P1A-01** (owner, preview) You opened every direction on its preview link, on your phone and on a computer, and picked the one that feels right (or asked for another round). Waivable `[-]` for a plain tool or when you brought a reference design.
- [ ] **G-P1A-02** (CI, reviewer) No exploration branch holds a secret or real personal data: CI's secret scan passed on every exploration PR, and the reviewer found only fixtures and the site's public copy in their diffs.
- [ ] **G-P1A-03** (reviewer) Nothing from exploration reached `main`: the exploration PRs are listed as closed under `## Decisions`, and `main` and the first P1b diff contain no screenshots and no exploration folders.

## ID changes from earlier versions

P1a is new. The visual-direction choice that was part of step 1 of the old P1 (and the
showcase addition to G-P1-03) is now **G-P1A-01**.
