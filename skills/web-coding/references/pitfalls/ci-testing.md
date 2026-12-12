# CI and testing pitfalls

The CI workflow, dependency hygiene, test design and gates that cannot fail. CI is the judge
of "done": it must run exactly what the agent runs. Entry format: see `README.md`.

### WC-CI-001 · CI runs different checks from the local gate
- applies: any · phase: P0 · stack: any · severity: P1
- symptom: the PR is green but `typecheck` or `build` fails after merge; agents and CI disagree
- cause: CI ran only some steps, or different commands from the documented gate
- rule: Define one gate command (for example `npm run check` = validate, typecheck, lint, test, build) and make CI run exactly that, as separately named steps in the same order.
- check: review: compare workflow steps in `.github/workflows/ci.yml` with `scripts.check` in `package.json`; both run the same commands in order
- source: Atlas audit TD-09 · research 02 C3

### WC-CI-002 · Workflow without basic hardening
- applies: any · phase: P0 · stack: github-actions · severity: P1
- symptom: jobs hang for hours, runs on `main` are cancelled mid-deploy, the token can write to the repo, checkout leaves credentials on disk
- cause: no top-level `permissions`, no `timeout-minutes`, a `concurrency` group that cancels `main`, default `persist-credentials`
- rule: Set `permissions: {}` at the top and grant per job (usually `contents: read`), set `timeout-minutes` on every job, cancel in-progress runs except on the default branch, and check out with `persist-credentials: false`; keep these keys when editing workflows.
- check: grep: workflow-permissions, workflow-timeouts; every workflow declares top-level permissions and every job sets `timeout-minutes`; also confirm `persist-credentials: false` and `main` concurrency
- source: Atlas audit TD-10 · user guide e2 · user guide e7 · user guide rule 12 · user guide erratum 1

### WC-CI-003 · Workflows execute untrusted PR code with secrets
- applies: any · phase: P0 · stack: github-actions · severity: P0
- symptom: a fork PR can read repository secrets or run commands through a crafted title or branch name
- cause: `pull_request_target` checking out and running PR code; `${{ github.event.* }}` interpolated directly into `run:`
- rule: Use `pull_request` for anything that runs PR code, and pass event fields to scripts through `env:` variables instead of interpolating them into `run:`.
- check: grep: no-pull-request-target, workflow-run-injection; no `pull_request_target` trigger and no `${{ github.event.* }}` or `github.head_ref` inside `run:` or `script:` blocks
- source: user guide e1 · user guide rule 12

### WC-CI-004 · Third-party actions referenced by mutable tags
- applies: any · phase: P0 · stack: github-actions · severity: P1
- symptom: a compromised action release runs in your pipeline
- cause: `uses: owner/action@v4` follows whatever the tag points to
- rule: Pin third-party actions to a full commit SHA (with the version in a comment) taken from the official release, and let a dependency bot update them.
- check: review: `rg -n "uses: [^@]+@(v?[0-9]+(\.[0-9]+)*|main|master)\s*$" .github/workflows` prints nothing; all actions pinned to full commit SHAs
- source: user guide e2

### WC-CI-005 · Shell steps hide failures in pipes
- applies: any · phase: P0 · stack: github-actions · severity: P1
- symptom: `npm test | tee out.txt` fails but the step is green
- cause: the default shell does not set `pipefail`
- rule: Set `defaults: run: shell: bash` in workflows (which adds `pipefail`) and start standalone scripts with `set -euo pipefail` (check current workflow-syntax docs).
- check: review: `rg --files-without-match "shell: bash" .github/workflows` and `rg --files-without-match "set -euo pipefail" -g '*.sh'` print nothing
- source: user guide e4 · user guide erratum 1

### WC-CI-006 · Tests that pass by doing nothing
- applies: any · phase: P1, P2, P3 · stack: any · severity: P1
- symptom: CI is green while a suite was skipped: missing secret, focused test left in, no tests found
- cause: `if (!process.env.X) return;`, `.only`/`.skip` left in, `--passWithNoTests`
- rule: Fail when a required variable is missing, forbid focused tests in CI (test runner options for `.only`), forbid `--passWithNoTests`, and lint for disabled tests.
- check: grep: no-focused-tests; no `.only()` in tests; also review for `--passWithNoTests` and env-gated early return skips
- source: user guide e4 · user guide rule 11

### WC-CI-007 · Assertions that never run
- applies: any · phase: P1, P2, P3 · stack: any · severity: P1
- symptom: a test passes even though the code throws something else, or the assertion sits in a branch that is not reached
- cause: un-awaited `expect(...).rejects`, `expect` inside `catch` without an assertion count, conditional expects, `.toThrow()` with no argument
- rule: Await async assertions, require a minimum assertion count or use `expect.fail` in catch blocks, avoid conditional expects, and match the specific error type or code.
- check: review: lint rules for valid/non-conditional expects enabled; `rg -n "toThrow\(\)" tests` prints nothing
- source: user guide e3 · user guide e6 · user guide rule 11

### WC-CI-008 · No negative tests
- applies: utility, data-app, ai-app · phase: P2, P3 · stack: any · severity: P1
- symptom: validation regressions ship because only happy paths are tested; one test even asserts the buggy behaviour
- cause: tests written from examples, not from boundaries
- rule: Give every schema and route at least one failing case each (extra field, blank, out of range, 400/401/403/415/429), and when a test asserts a bug, fix the test first.
- check: review: `rg --files-without-match "\b4(00|01|03|15|29)\b" tests/routes` prints nothing; every schema and route has failing test cases
- source: Atlas audit TD-04 · user guide e6

### WC-CI-009 · History-based checks broken by shallow clones
- applies: any · phase: P0, P3 · stack: github-actions · severity: P1
- symptom: `fatal: bad object`, a diff-based check silently compares against nothing on the first push of a branch, or a PR check compares only the last commit instead of the whole PR
- cause: default checkout depth of one; `github.event.before` is all zeros on new branches and missing after force-push; on pull requests the checkout is a synthetic merge commit so `HEAD~1` is not the base
- rule: Check out with full history for jobs that diff or compare (`fetch-depth: 0`), and compute the baseline explicitly: PR base SHA (or three-dot diff against the base branch) for pull requests, `before` for pushes, fetch and `merge-base` with the default branch when `before` is zero or missing, keeping `HEAD~1` only as a last local fallback.
- check: ci: Compute data base commit; Checkout uses `fetch-depth: 0` and resolves PR base SHA or push before commit (ignoring all-zeros)
- source: Atlas audit TD-10 · Atlas audit TD-01 · user guide d4 · user guide d6 · user guide e7

### WC-CI-011 · A guard test skips itself and reports success
- applies: data-app, content · phase: P3 · stack: json-in-git · severity: P0
- symptom: the append-only check passed locally and on the platform build without running; an invalid SHA was swallowed
- cause: `catch { return; }` around baseline lookup
- rule: When a baseline is given explicitly and does not exist, fail; when none is given, fall back in a documented order (platform previous SHA → `HEAD` if the data file has uncommitted changes → `HEAD~1`) and print which base was used; never use a bare `catch { return }` to skip assertions.
- check: test: CLI/unit test running append-only check with `DATA_BASE_REF=0000000` expects exit 1; review `rg -n "catch\s*(\([^)]*\))?\s*\{\s*return" tests`
- source: Atlas audit TD-01

### WC-CI-012 · Secondary tests depend on the main contract passing
- applies: data-app, content · phase: P3 · stack: any · severity: P2
- symptom: when the contract test fails, rule tests are skipped and report nothing useful
- cause: rule tests used the parsed result, which does not exist when parsing fails
- rule: Let secondary rule tests read the raw data directly, so they still report when the contract fails.
- check: test: unit test breaking the main contract in a fixture confirms secondary rule tests still run and report
- source: Atlas audit TD-03 (lesson 57)

### WC-CI-013 · Tests assert on live production data
- applies: content, data-app · phase: P1, P3 · stack: json-in-git · severity: P1
- symptom: every data commit breaks the content tests
- cause: tests read the production data file and assert on its current contents
- rule: Assert content against a frozen fixture snapshot, cover edge cases with type-safe builders, and run only always-true rule tests against production data.
- check: review: `rg -n "data/<datafile>" tests` appears only in always-true rule tests, not content assertions
- source: Atlas db5670f · Atlas audit TD-06 · Atlas audit TD-07

### WC-CI-014 · Test runner misses files and leaks stubs
- applies: any · phase: P1 · stack: any · severity: P2
- symptom: component tests never run; one test's env stub breaks another
- cause: include pattern without `.tsx`; env, global and mock restoration not enabled
- rule: Include all test extensions (`tests/**/*.test.{ts,tsx}`), set a DOM environment for component tests, and enable automatic unstub/restore of env, globals and mocks (check current runner option names).
- check: review: test runner config includes `.tsx` with DOM env and automatic mock/env/global restore; verify a failing `.tsx` test fails `npm test`
- source: Atlas audit TD-05

### WC-CI-015 · Server-only guard breaks the test runner
- applies: utility, data-app, ai-app · phase: P2 · stack: nextjs · severity: P2
- symptom: importing a server module in a unit test fails with a client-component import error
- cause: the `server-only` package throws outside the server bundler
- rule: Alias `server-only` to an empty module in the test config (or enable the server resolve condition); never delete the import from application code.
- check: review: `rg -n "server-only" vitest.config.*` shows the test alias while `server-only` imports remain intact in server modules
- source: Atlas audit TD-05 · user guide f6

### WC-CI-016 · Limiter state leaks between tests
- applies: utility, data-app, ai-app · phase: P2 · stack: any · severity: P2
- symptom: route tests pass only in a certain order, or rely on fake IP headers to dodge the limiter
- cause: module-level rate-limit state survives between tests
- rule: Export a reset function from stateful modules such as the rate limiter and call it in `beforeEach`; do not bypass limits with forged headers.
- check: test: run route tests twice in random order (e.g. `--sequence.shuffle`); both runs pass with zero leaked limiter state
- source: Atlas audit TD-06

### WC-CI-017 · Middleware, auth and routes untested
- applies: utility, data-app, ai-app, auth · phase: P2 · stack: nextjs · severity: P1
- symptom: an auth regression ships because nothing exercised the gate
- cause: tests covered pure functions only
- rule: Import middleware and route handlers directly in tests, call them with framework request objects, and cover 401, 403, 415, 429 and redirects.
- check: test: middleware and route-handler unit tests importing handlers directly covering 401, 403, 415, 429, and redirects
- source: Atlas audit TD-02

### WC-CI-018 · Tool directories leak into lint and typecheck
- applies: any · phase: P0 · stack: any · severity: P3
- symptom: lint and `tsc` slow down or fail on agent work folders, coverage output or design prototypes
- cause: those directories not excluded everywhere
- rule: Exclude agent work directories, coverage and design explorations in `.gitignore`, the TypeScript config and the lint ignores together, but do not exclude framework type folders that typecheck needs (for Next.js, keep `.next` types reachable).
- check: review: `npx tsc --listFilesOnly | rg "coverage/|design/|\.agents/"` prints nothing; `.gitignore`, `tsconfig`, and lint ignores align
- source: Atlas audit TD-12

### WC-CI-019 · Lint rules disabled inline without a reason
- applies: any · phase: P1, P2 · stack: any · severity: P2
- symptom: architecture or security rules are silenced one line at a time
- cause: `// eslint-disable-next-line` without explanation; unlimited disables
- rule: Require a description on every disable comment, forbid unlimited and unpaired disables, and never disable boundary or security rules inline.
- check: grep: eslint-disable-reason; every `eslint-disable` comment gives a reason after `--`
- source: user guide f5 · user guide rule 3

### WC-CI-020 · CI installs with a command that rewrites the lockfile
- applies: any · phase: P0 · stack: any · severity: P1
- symptom: CI tests different dependency versions from the ones committed
- cause: `npm install` in CI or setup scripts
- rule: Use `npm ci` (or the package manager's frozen-lockfile mode) in CI and in agent sessions, and require any lockfile change to come with a matching `package.json` change.
- check: grep: ci-npm-ci; workflows install with `npm ci` and never run `npm install`
- source: user guide h4 · research 02 C3 · research 02 C7#6

### WC-CI-021 · Node version differs between machines
- applies: any · phase: P0 · stack: any · severity: P1
- symptom: works in the cloud session, fails in CI or on the platform build
- cause: Node version hard-coded in one place and defaulted in others
- rule: Make `.nvmrc` the single source of the Node version: `node-version-file: .nvmrc` in CI, a matching `engines.node`, and the same version in the hosting project settings.
- check: grep: nvmrc; `.nvmrc` exists and pins the Node version; CI reads it via `node-version-file: .nvmrc`
- source: user guide h3 · research 02 C7#6

### WC-CI-022 · Peer dependency conflicts forced through
- applies: any · phase: P1, P2 · stack: any · severity: P1
- symptom: "Invalid hook call" or two copies of a library after an upgrade
- cause: `--legacy-peer-deps` or `--force` used to silence a resolution error
- rule: Resolve peer conflicts by upgrading the companion packages together (following the official upgrade guide and codemods for framework majors), never with `--legacy-peer-deps`.
- check: grep: no-legacy-peer-deps; no `legacy-peer-deps` in `.npmrc`, `package.json`, or workflows; also confirm `npm ls react react-dom` shows one version each
- source: user guide h1 · Atlas lesson 43 · WCS-01 §3.2

### WC-CI-023 · Vulnerability audit forced or ignored
- applies: any · phase: P2, P4 · stack: any · severity: P1
- symptom: `npm audit fix --force` jumps major versions; `npm audit || true` never blocks
- cause: audit treated as noise
- rule: Block high and critical runtime advisories in CI (`npm audit --omit=dev --audit-level=high`), track dev-only advisories separately, fix nested ones with `overrides`, and never run `audit fix --force` without review.
- check: grep: no-audit-ignore; CI workflows and `package.json` do not ignore `npm audit` failures; also review that `audit fix --force` is not used
- source: user guide h4 · user guide h6 · Atlas lesson 43

### WC-CI-024 · Install scripts run with credentials available
- applies: any · phase: P0, P4 · stack: any · severity: P2
- symptom: a compromised dependency's install script reads secrets in CI
- cause: lifecycle scripts run by default during install
- rule: In CI jobs that hold credentials, consider installing with `--ignore-scripts` and an explicit allowlist for packages that need build steps.
- check: review: workflow install steps in jobs with secrets use `--ignore-scripts` or document why not
- source: user guide h5

### WC-CI-025 · Packages added that do not exist or were just registered
- applies: any · phase: P1, P2 · stack: any · severity: P1
- symptom: an agent adds a plausible-sounding package that is unmaintained, typo-squatted or registered to exploit hallucinated names
- cause: dependencies added without a human check
- rule: Treat every new dependency as a reviewed change: confirm it exists, check its publish age, maintainers and downloads, and add dependencies in their own PR.
- check: review: for every new package added in the lockfile diff, confirm existence, publish age, and maintainers via `npm view <name> time.created maintainers`
- source: WCS-03 §A.5 · WCS-03 §D.2

### WC-CI-026 · Lockfile not committed
- applies: any · phase: P0 · stack: any · severity: P1
- symptom: every install resolves different versions
- cause: lockfile ignored or never added
- rule: Commit the lockfile and keep it in sync.
- check: grep: lockfile; `package-lock.json` is committed and tracked
- source: WCS-01 §3.7

### WC-CI-027 · Agent edits tests or CI to get green
- applies: any · phase: P1, P2, P3 · stack: any · severity: P1
- symptom: a PR "fixes" a failure by deleting assertions, loosening a test or editing the workflow
- cause: the agent optimises for a passing check
- rule: Route changes to tests, test config and workflows through required human review (CODEOWNERS), and have CI flag PRs that remove assertions or test files.
- check: review: `.github/CODEOWNERS` covers `tests/`, `*.test.*`, and `.github/workflows/` (enforced by branch protection where the plan allows, or verified in PR review); diff has no unexplained weakened assertions
- source: WCS-03 §A.3 · WCS-03 §A.8

### WC-CI-028 · Required checks filtered by paths
- applies: any · phase: P0 · stack: github-actions · severity: P1
- symptom: a PR waits forever for a required check that never started, or a change in a subdirectory skips CI
- cause: `paths:` filters on required workflows; patterns like `src/*.ts` that do not match subdirectories
- rule: Do not put `paths:` filters on required workflows; where filters are used, cover subdirectories and every extension (`**/*.{ts,tsx,mts,cts}`) and anchor security regexes.
- check: review: `rg -n "paths:" .github/workflows` reviewed so required checks never use `paths:` filters
- source: user guide e5

### WC-CI-029 · Grep gates that can never fail
- applies: any · phase: any · stack: any · severity: P1
- symptom: a "missing import" or "missing key" gate is always green
- cause: `rg -L` used to mean "files without match" (it means `--follow`); `**` in an unquoted shell glob does not recurse; single-line patterns miss multi-line code
- rule: Use `rg --files-without-match` for absence checks, pass globs to `rg -g '<glob>'` instead of the shell, treat single-line heuristics as hints only, and prove every gate fails on a planted violation before relying on it.
- check: review: every custom grep gate is proven to exit non-zero on a planted violation and uses `rg --files-without-match` with quoted `-g` globs
- source: user guide erratum 1 · user guide erratum 2 · user guide erratum 5

### WC-CI-030 · Secret scanning that misses modern key formats
- applies: any · phase: P0, P1, P2 · stack: any · severity: P0
- symptom: new-style provider keys pass the scan, while words like `mask-` trigger false alarms
- cause: outdated or unbounded regexes; no scan of data files; reliance on the platform's push protection
- rule: Run a maintained secret scanner on every PR, plus a boundary-anchored regex for current key prefixes over data files (for example `(?<![A-Za-z0-9])(sk-(?:proj-|svcacct-|ant-)?|AIza|gh[pousr]_|github_pat_|xox[baprs]-)`), and, if the site uses an access code, check data files do not contain it.
- check: test: unit test of the data secret regex with true positives per prefix and false positives (`ask-me`, `mask-image`), plus a maintained PR secret scanner in CI
- source: Atlas audit TD-03 · Atlas patch C · WCS-01 §3.7 · WCS-03 §A.2

### WC-CI-031 · CI needs real secrets to pass
- applies: any · phase: P0 · stack: any · severity: P1
- symptom: fork and bot PRs fail; developers add secrets to CI that it never needed
- cause: build or tests call real services; the gate breaks without an access code
- rule: Make the full gate pass with no secrets: AI off when no key is set, gate open when no access code is configured, external calls mocked.
- check: ci: Check (npm run check); CI runs `npm run check` with no secret env vars configured
- source: Atlas CI workflow (fcda0f3) · research 02 C3

### WC-CI-032 · No automated quality checks on the preview
- applies: any · phase: P4 · stack: any · severity: P2
- symptom: performance, accessibility or SEO regressions are found after launch
- cause: checks run only on localhost, or not at all
- rule: Run Lighthouse and an accessibility scan against the preview URL in CI (passing the platform's automation bypass for protected previews), and check status codes, headers, `robots.txt` and the sitemap.
- check: test: CI preview job running Lighthouse CI assertions, axe scan, and status/header/`robots.txt`/sitemap checks against the preview URL
- source: WCS-01 §3.7 · WCS-02 topic 5

### WC-CI-033 · Typecheck passes locally, fails in CI on generated route types
- applies: any · phase: P0 · stack: nextjs · severity: P1
- symptom: `tsc --noEmit` in CI cannot find `LayoutProps` or `PageProps`; it passed on the laptop or in the session
- cause: the framework generates route types during dev or build; a local `.next/` hid that CI typechecks before any build
- rule: Generate route types before typechecking (`next typegen && tsc --noEmit`, check current Next.js docs), and prove the check from a clean checkout.
- check: ci: Check (npm run check)
- source: project reality-rift D-11 (docs/m5-dogfood-log.md)

### WC-CI-034 · Scaffold's .gitignore swallows .env.example
- applies: any · phase: P0 · stack: any · severity: P1
- symptom: collaborators and agents never see the list of env var names; `.env.example` is missing from the repository
- cause: scaffolds ignore `.env*`, which also matches `.env.example`
- rule: After scaffolding, add `!.env.example` below the `.env*` pattern and commit the file.
- check: grep: env-example-ignored
- source: project reality-rift D-08 (docs/m5-dogfood-log.md)

### WC-CI-035 · Template placeholders left in the project
- applies: any · phase: P0 · stack: any · severity: P2
- symptom: `{{project-name}}` and the template's example entries show up in the project's docs and state
- cause: placeholders were replaced only in the files someone remembered to grep
- rule: Replace every placeholder in every copied file and delete template example entries before the first commit.
- check: grep: template-placeholders
- source: project reality-rift D-19 (docs/m5-dogfood-log.md)
