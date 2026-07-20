# culprits — internal product spec (pre-release)

*The original research-phase spec, preserved as a receipt: problem, ICP, MVP contract,
risks, and the kill criterion the project was built against. Written under the research
codename **suspect**, which the other notes in this folder keep. For the user-facing
intro, see the [repo README](../README.md).*

**Test fails, 40 lines changed — these 3 lines are the culprits.**

Spectrum-based fault localization (SBFL) for JS/TS as a single command. `culprits` runs
your project's existing vitest suite once with per-test coverage, computes per-line
suspiciousness (lines covered disproportionately by failing vs. passing tests —
DStar(*=2) primary, Ochiai secondary), and prints a small ranked list of suspect lines
with evidence: which failing tests hit each line. No config, no daemon, no index, no API
key, no LLM calls — v1 is fully deterministic.

```
npx culprits
```

---

## The problem

A test fails after a change that touched dozens of lines. Humans binary-search with
`console.log`; coding agents re-read every changed file and burn context guessing. The
information needed to shortlist the culprit already exists — which tests fail and which
lines each test executes — nobody in JS/TS-land computes it. SBFL is a 1997-lineage
technique (Reps/Ball/Das/Larus FSE '97; Tarantula, Jones et al.; Ochiai, Abreu et al.;
DStar, Wong et al.) that is standard tooling in Java (GZoltar) and Python research
pipelines, and simply unshipped for JS/TS.

Competitor sweep (verified 2026-07-15, registry-checked per house method rule): **no
shipped JS/TS SBFL tool exists on npm or GitHub.** The only genuine prior art is the
unpublished, dormant (Dec 2023) MIT-licensed `@fault/*` "FaultJS" packages inside
`the-monorepo/nexus` — Mocha-era, never on npm; a reference implementation, not a
competitor. `tarantula-fl` on npm is Solidity-only. Nearest adjacent tools: Wallaby.js's
paid AI modes (in-editor, exposes raw execution facts to an LLM, **no ranked suspect
list**, needs a license) and `@djankies/vitest-mcp` (free MCP server, structured test
output and coverage gaps, **no ranking**). Nobody ships a ranked list — that is the
wedge: CLI + ranked evidence + free + no editor. Receipts: `notes/research-2026-07-15.md`.

## Target user (ICP)

Two consumers, one output:

- **Human dev**: mid-debug, suite failing, wants a shortlist before reaching for the
  debugger. Reads the human format.
- **Coding agent** (Claude Code and friends): "my test fails, which of my 40 changed
  lines is the bug." Pipes `culprits --json` (or the plain-text output) into its context
  and jumps straight to the top suspects instead of re-reading the diff. Ships with a
  thin Claude Code skill wrapper that teaches the model when to reach for it.

Buy trigger: any red test run where the cause isn't obvious from the assertion message.

## MVP scope (v1)

One command, TypeScript, published as `culprits` with bin `culprits`:

1. **Run** the project's existing vitest suite once (`npx culprits` from the repo
   root), collecting per-test line coverage. No test changes, no config file, no separate
   instrumentation step.
2. **Compute** the four SBFL counters per line — ef/ep (failing/passing tests covering
   the line), nf/np (failing/passing not covering it) — then **DStar2 = ef²/(ep+nf) as
   the ranking key** (reported as `"inf"` when ep+nf = 0; inf sorts above all finite
   values) and Ochiai = ef / √((ef+nf)·(ef+ep)) as the secondary score. Both are always
   displayed. DStar2-primary is a measured decision, not a preference: on the 19-trial
   seeded-bug benchmark (`notes/benchmark-2026-07-16.md`) DStar2 was never worse than
   Ochiai and strictly better in 7 trials (worst Ochiai failures: 82→19 on an
   integration-heavy repo; 23→2 and 150→138 on high-traffic lines).
3. **Print** the top-N suspect lines (default **10**), grouped by file, each with scores,
   counters, source snippet, and the IDs of the failing tests covering it. Lines covered
   by **all** failing tests (nf = 0) carry an `[all-fail]` badge — a display marker only,
   never a sort key or filter (a hard nf=0 filter ejected the true bug on the benchmark
   when one unrelated interfering test failed).

Flags (v1 complete list):

- `--json` — machine format (schema below).
- `-n <N>` / `--top <N>` — number of suspect lines (default 10).
- `--all` — full nonzero-score list (never the default; see the noise caveat under Risks).
- `-- <args>` — everything after `--` is passed through to vitest (e.g. a file filter).

Runner support: **vitest first** (v1). Jest second **only if cheap** (researched path:
jest-circus `handleTestEvent` + `--testEnvironment` injection) — v1.1 at the earliest,
and dropped without ceremony if it isn't cheap.

### Scoping guidance (measured, 2026-07-16 benchmark)

Default and first move: **run the full suite.** Passing tests are the discriminator —
scoping them away is how rankings get worse. Measured on the benchmark:

- Scoping (running a subset via `-- <filter>`) **helps** when the failing tests are
  integration-style with broad unique coverage: measured rank improvements 150→14, 23→2,
  82→8.
- Scoping **hurts** when it removes discriminating passing tests: measured degradations
  9→35 and 5→17.
- Scoping down to a **single failing test** degenerates to tie-luck over the executed
  slice (measured: rank 120).

Rule of thumb the skill wrapper encodes: full suite first; scope only when the top of
the full-suite ranking is dominated by broad integration coverage, and never below "the
failing tests plus the passing tests of the modules they touch."

### Mechanism (spike-validated 2026-07-15)

Custom Vitest runner extending `TestRunner` (exported as `VitestTestRunner` from
`vitest/runners` in vitest 4) with `onBeforeRunTask`/`onAfterRunTask` hooks + a
same-thread `node:inspector/promises` Session using `Profiler.takePreciseCoverage`,
injected via a synthetic `--config` that extends the project's own vitest config (CLI
flags documented to override project config). **Measured working** (2026-07-15, vitest
4.1.10, Node 22) under both `--pool=threads` and `--pool=forks`; failing tests still fire
`onAfterRunTask` with correct coverage.

Measured mechanics (supersede earlier assumptions):

- `takePreciseCoverage` is **incremental**, not cumulative — each take resets the
  isolate's counters. The take in `onBeforeRunTask` acts as a flush (discarding
  between-test activity such as imports), and the take in `onAfterRunTask` alone *is* the
  per-test delta. No diffing of cumulative snapshots.
- Coverage ranges are byte offsets into the vite-**transformed** module (offsets exceed
  the source file's length), so source-map translation is required for line numbers —
  via `ast-v8-to-istanbul`, the package Vitest itself uses. Script URLs are clean
  `file://` paths, so file-level attribution works even before mapping.
- Import-time top-level code is attributed to no test (flushed by the before-hook) —
  consistent with the module-scope exclusion below.

**Fallback** (kept on the shelf, currently not needed): istanbul-provider
snapshot-and-reset of the global coverage object via injected `setupFiles`.

Measured limitations v1 must handle (also under Risks):

- `test.concurrent` tests are **unattributable** — attribution collapses onto whichever
  concurrent test's after-hook snapshots first (one test gets everything, the other an
  empty delta). v1 serializes concurrent tests or flags those records as unattributable
  (detectable: >1 outstanding baseline).
- Mutually exclusive with the project's own `--coverage` (v8 provider): running both
  **silently zeroes** the official coverage report — no crash, no error. v1 detects
  `coverage.enabled` and refuses with a clear message (exit 2). Istanbul provider
  untested — likely unaffected, but that is a guess, labeled as such.
- Workspace / `test.projects` configs are **not supported in v1** (measured 2026-07-16:
  the root `test.runner` override does not propagate into sub-projects, so no per-test
  records are produced). v1 detects multi-project configs and refuses with a clear
  message (exit 1) rather than reporting nonsense. Scoped follow-up, not a quick fix.
- If any test file fails to *collect* (import/config error), the coverage universe is
  incomplete and v1 refuses to rank (exit 1, naming the count of failed files) — a
  partial ranking would be confidently wrong, the tool's worst failure class
  (measured on a real repo 2026-07-16: a dropped `resolve.alias` silently lost
  190 of 1275 tests before this guard existed).
- Code inside **spawned workers / child processes** gets no coverage — the inspector
  session lives in the test process (measured 2026-07-16, benchmark).
- Repos whose vitest config **aliases the package to built `dist/` output** rank in dist
  coordinates, not source coordinates (measured: tinypool pattern). Correct but
  unhelpful line numbers; documented, not solved in v1.
- **Yarn PnP repos**: vitest itself doesn't run without the node-modules linker —
  environment limitation, not a culprits bug (measured 2026-07-16).

### Spectrum definition (what's rankable)

- Line-level, after source-map translation back to the user's source.
- Only executable statements are ranked; declaration lines, braces, blanks are not.
- **Module-scope lines are excluded in v1**: a module evaluates once, at import time,
  and the measured mechanism flushes between-test activity — so top-level code is
  attributed to no test at all. Documented limitation, revisit in v2.
- A failing test contributes its entire executed spectrum, including code that ran before
  the assertion threw (see the fixture: a failing combined test drags `mean`'s innocent
  lines into the list at low rank — that's correct SBFL behavior, not a bug).
- Lines with ef = 0 never appear in output.
- **Continuation-line blind spot (measured)**: V8 attributes a multi-line statement to
  its *first* line, so a bug on a continuation line is invisible to the ranking — the
  benchmark measured this on ~20% of seeded single-line bugs (5/24 trials,
  `notes/benchmark-2026-07-16.md`). v1.1 direction: statement-anchored attribution
  (rank the statement span, not the first line).

## Output contract

Goldens are the contract: `spec/output-samples/fixture-basic.txt` (human) and
`fixture-basic.json` (`--json`), hand-derived from `spec/input-samples/fixture-basic/`
with the full counter arithmetic shown in `spec/output-samples/DERIVATION.md`. The seeded
buggy line ranks #1 by both formulas.

**Human format** (deterministic, agent-pipeable — no timestamps, no durations, no colors
when piped):

```
culprits · runner: vitest · tests: 11 (8 passed, 3 failed)

failing tests
  F1  test/median.test.js > median > even length returns average of the two middle elements
  ...

top 8 suspects (all lines with nonzero score; ranked by dstar2)

src/stats.js
  #1  L12  ochiai 0.866  dstar2 9.000  ef 3/3 (F1 F2 F3)  ep 1/8  [all-fail]
        return (sorted[mid] + sorted[mid + 1]) / 2;
  ...
```

Failing tests are named once in a header and referenced by short IDs (`F1`…) per line —
evidence without repetition. Suspects are grouped under their file path. Scores print
with 3 decimals. Fields are two-space separated, unpadded. The nf=0 badge is pinned as
two spaces plus the literal `[all-fail]` appended after the `ep` field on the suspect
metadata line, present exactly when the line is covered by all failing tests; ASCII,
pipe-safe, display-only.

**`--json` format**: top-level `version` (schema version, starts at 1), `tool`
(`"culprits"`), `runner`, `rankedBy` (`"dstar2"`), `tests` (total/passed/failed/skipped),
`failingTests` (id/file/name), `suspects` (rank, file, line, trimmed source, ochiai and
dstar2 rounded to 4 decimals, raw `counters` {ef,ep,nf,np}, `failingTests` ID refs,
`passingCovering` count, `coveredByAllFailing` boolean — true exactly when nf = 0, the
JSON form of the `[all-fail]` badge), `totalNonzeroSuspects`, `truncated`. Raw counters
are always included so a consumer can recompute or re-rank with any formula. Numeric encoding: scores are JSON **numbers**, not
strings — rounded via `Math.round(x * 1e4) / 1e4` and then serialized naturally by
`JSON.stringify`, so trailing zeros drop (`0.866`, not `"0.8660"`) and integers stay bare
(`9`, not `9.0000`). This rule reproduces the golden byte-for-byte.

**Determinism & ties**: identical spectra score identically (ranks 2–4 tie in the
fixture — honest and unavoidable in SBFL). Total order: DStar2 desc (`inf` above all
finite values), Ochiai desc, ef desc, file path asc, line number asc. Same input →
byte-identical output.

**Exit codes**:

| Code | Meaning |
|------|---------|
| 0 | Ranking produced (≥1 failing test, coverage collected) |
| 1 | Runtime/internal failure (vitest crashed, or coverage collection failed) |
| 2 | Usage error (bad flags, no vitest in project) |
| 3 | Suite is green — nothing to localize (distinct so agents can branch on it) |

## Non-goals (v1)

- **No LLM calls, no "AI explanation" layer.** v1 is a deterministic instrument. The
  agent consuming the output brings its own reasoning.
- **No jest in v1** (v1.1 candidate, only if cheap), no mocha, no node:test.
- **No watch mode, daemon, or history.** One run, one report.
- **No auto-fix / repair.** Localization only.
- **No mutation-based fault localization (MBFL), slicing, or predicate switching.**
  SBFL's known accuracy ceiling is accepted; MBFL is a different cost class.
- **No editor integration.** CLI + JSON is the whole surface; anyone can build UI on it.
- **No branch/method-level aggregation beyond file grouping** in v1.
- **No flaky-test handling** — a flaky suite gives garbage counters; documented, not solved.

## Pricing

**Free OSS (MIT).** This deliberately breaks the repo's "price early" rule, for stated
reasons rather than by drift:

- There is no evidence anyone pays for standalone fault localization in any ecosystem —
  GZoltar (Java) is free academia, Wallaby monetizes an editor experience, not the
  ranking. Pricing v1 would test willingness-to-pay for a category with zero purchase
  history, on top of testing the mechanism. Two unknowns, two weeks.
- The realistic consumer that makes this spread is coding agents, and agent tool-chains
  adopt free npx-able tools (winner pattern in the repo README: Context7, Fetch,
  Sequential Thinking — all free, all distribution). A paywall at the door violates the
  zero-adoption-cost constraint that is the whole thesis.
- Honest framing: this is a **distribution generic** for the portfolio, like
  virtual-monorepo — the return is reach, reputation, and a proven agent-tooling channel
  for the paid generics. If usage reveals a paid layer (CI mode with history, org
  dashboards), that's a separate, evidence-backed decision later — not promised here.

## Distribution loop

1. **npm** (`culprits`) — README optimized for the searches that exist: "vitest which
   line failed", "fault localization javascript", "debug failing test coverage".
2. **Claude Code skill wrapper** — thin `SKILL.md` + `plugin.json` (skeleton: `awesome:0`)
   that tells the model: on a failing-test task in a vitest repo, run `npx culprits
   --json` before reading the diff. Per house doctrine, distribute via aggregator
   directories + find-skills leaderboard: skills.sh (automatic on correct layout),
   SkillsMP (auto-crawls), anthropics/claude-plugins-community submission,
   heilcheng/awesome-agent-skills PR. Skip SEO scraper directories.
3. **One write-up** at launch: "SBFL is 28 years old and JS never got it" — technique
   with receipts, aimed at HN/lobste.rs, not content-marketing volume.

**Weekly loop**: check npm downloads + skill installs + issues; one distribution action
per week (aggregator PR, a reply in a vitest debugging thread, submission status check).
Log in `notes/`.

## Risks (honest ones)

- **Mechanism risk — reduced but not closed.** The custom-runner + inspector-delta core
  is spike-validated (2026-07-15, vitest 4.1.10, Node 22, both pools), but two surfaces
  remain unproven: synthetic-config injection over arbitrary user vitest configs, and
  source-map fidelity through Vite transforms at line granularity (`ast-v8-to-istanbul`
  path — coverage offsets are into transformed code, measured). Two measured sharp edges
  must be productized, not just known: `test.concurrent` attribution is unrecoverable
  (serialize or flag), and coexistence with the project's own v8 `--coverage` silently
  zeroes the official report (detect and refuse). There is a named fallback (istanbul
  snapshot-and-reset — a contingency plan only, not implemented in v1), and the kill
  criterion below gates on the mechanism reproducing the golden. (Outcome: the primary
  mechanism met the gate on 2026-07-16; the fallback was never built.)
- **LLM-noise caveat (reason the default output is small).** A fresh, *unreviewed*
  preprint (arXiv:2604.05481, Apr 2026) found that dumping maximal line-level
  localization into LLM repair prompts can **degrade** repair via noise; file-level
  grouping + precise pointers did better. Thin evidence (n=1 preprint), but it aligns
  with the design anyway: default top-10, grouped by file, per-line evidence — the full
  list only behind `--all`. If peer review overturns it, `--all` is already there.
- **SBFL's intrinsic accuracy ceiling.** With a single failing test and no
  near-miss passing tests, everything the failing test touched ties — the ranking
  degenerates to "the executed slice." Decades of literature say SBFL shines with
  multiple failing tests + overlapping passing coverage and is mediocre otherwise.
  The tool must say so in its output rather than fake confidence (a tie of 30 lines at
  score 1.0 is a fact worth printing honestly).
- **Coincidental correctness** (passing tests that execute the bug) drags the buggy
  line's score down — known limitation, deliberately included in the fixture.
- **Vitest API churn.** The advanced runner API is semver-minor territory; every vitest
  major is a maintenance tax on a free tool.
- **Adjacent-incumbent absorption.** Vitest itself or Wallaby could ship a ranked list;
  for Wallaby it's an obvious extension of their AI mode. Mitigation is honestly just
  speed and being free.
- **Name.** npm `suspect` is taken (unrelated live package, not disputable).
  RESOLVED 2026-07-16 (operator decision at contract freeze): ships as **`culprits`**
  (package + bin; confirmed free). The research codename "suspect" survives in the
  research notes and some internal identifiers.

## Kill criterion (set 2026-07-15, before any code)

Two-week clock started **2026-07-15**; public (a stranger can `npx culprits` on their
own vitest repo) by **2026-07-29**.

1. **Mechanism gate (kill/fallback by 2026-07-22):** the spike must reproduce
   `spec/output-samples/fixture-basic.json` from the fixture via real per-test coverage —
   seeded line #1, counters exact. If the primary mechanism can't by 2026-07-22, switch
   to the istanbul fallback; if *that* can't by 2026-07-25, kill before publishing —
   an SBFL tool that mis-attributes coverage is worse than none.
2. **Adoption gate (kill by 2026-08-12):** two weeks after public, near-zero traction —
   no meaningful npm downloads/skill installs and zero external signal (issue, mention,
   install trend) via the distribution loop — means the "agents need a localizer" thesis
   failed in practice; stop. No rescue attempts via editor plugins or LLM layers; the
   thesis was CLI-or-nothing.
