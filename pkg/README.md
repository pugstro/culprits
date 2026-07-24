# culprits

**Test fails, 40 lines changed — these 3 lines are the culprits.**

Spectrum-based fault localization (SBFL) for Vitest and Jest, as a single command.
`culprits` runs your project's existing suite once with per-test coverage, computes per-line
suspiciousness (lines covered disproportionately by failing vs. passing tests — DStar(\*=2)
primary, Ochiai as the first tie-break), and prints a small ranked list of suspect lines
with evidence: which failing tests hit each line. No config, no daemon, no API key, no LLM
calls — fully deterministic.

```
npx @precisionutilityguild/culprits
```

## Usage

Run from a repo that uses Vitest or Jest:

```
culprits                 # human-readable ranked list (default top 10)
culprits --json          # machine format
culprits -n 20           # show the top 20
culprits --all           # every line with a nonzero score
culprits --runner jest   # override automatic runner detection
culprits -- test/foo.js  # everything after -- is passed through to the runner
```

The runner's own reporter is written to stderr; the culprits report is the only thing on
stdout, so `culprits --json > out.json` and piping into an agent are byte-stable.

Lines covered by **all** failing tests (nf = 0) carry an `[all-fail]` badge in the human
output and `"coveredByAllFailing": true` in JSON — a display marker only, never a sort key.

## Runner support

| Runner | Versions | Injection | Project config |
|--------|----------|-----------|----------------|
| Vitest | 4+ | Custom runner through a merged synthetic config | Inherited |
| Jest | 30+ | jest-circus environment via CLI; serialized in-band | Inherited |

Both packages are optional peers: the consuming project needs only the runner it uses.

## Exit codes

| Code | Meaning |
|------|---------|
| 0 | Ranking produced (≥1 failing test, coverage collected) |
| 1 | Runtime/internal failure (runner crashed, no coverage collected) |
| 2 | Usage error (bad flags, missing selected runner, or project coverage is on) |
| 3 | Suite is green — nothing to localize |

## How it works

A runner adapter snapshots `node:inspector` precise coverage around every test. Vitest
uses a custom runner injected through a merged synthetic config. Jest uses a custom
jest-circus environment selected through CLI flags and forces `--runInBand` plus
`--maxConcurrency=1`; the project's config, transforms, module mappings, and test match
rules remain active. Captured executed sources and their source maps are converted to
original lines with `ast-v8-to-istanbul`. Per line it counts failing/passing tests that
cover it and ranks by DStar2, breaking ties with Ochiai.

If any test files fail to *collect* (a bad import, an unresolved alias, a syntax error),
culprits refuses rather than ranking a partial run — run the selected runner directly to
see why.

## What to expect from the ranking

Measured on real repos with seeded bugs (receipts in the repo's `notes/`), discrimination
scales with failing-test diversity and falls with coverage breadth:

- **Several failing unit tests** → the right line (benchmark fixture: bug ranked #1).
- **One failing unit test** → the right function: the suspects fill the culprit's
  neighborhood, but a single failing test cannot discriminate between lines on its own
  always-executed path.
- **Integration-heavy full-suite runs** → module-level signal at best; innocent lines
  covered only by the failing integration tests float up. Scope the run to the affected
  area (`culprits -- test/that-area`) for line-level signal. On a 1275-test repo, scoping
  moved the seeded bug from rank 19 to inside the top 10, all suspects in the right function.

## Limitations

- **Vitest 4+ and Jest 30+ only.** Detection prefers Jest when a Jest config/`jest` field
  exists, selects a sole declared Jest dependency, and otherwise preserves the Vitest
  default. Use `--runner vitest|jest` to override it.
- **Module-scope (top-level) code is not ranked** — it evaluates once at import time and
  is attributed to no single test.
- `test.concurrent` tests are serialized (`maxConcurrency: 1`) so their coverage can be
  attributed; any residual overlap is flagged and excluded.
- Coexisting with project-owned coverage conflicts with per-test collection, so culprits
  refuses Vitest `coverage.enabled`, Jest `collectCoverage`, and `--coverage`.
- **Vitest workspace / `test.projects` configs are not supported** — the coverage
  runner is injected at the root and vitest does not propagate it into sub-projects, so
  culprits refuses; run it inside an individual project directory instead.
- **Jest `projects` configs are not supported**; run inside one project directory.
- A transformed Jest file must expose a usable source map. Unverifiable files are
  excluded rather than mapped to guessed lines.
- Jest requires jest-circus and the default Node environment. Custom/per-file environments
  and retry attempts are refused when they prevent one coverage record per reported test.

### Known limitations (Jest)

Two accepted risks in the Jest runner:

- The incomplete-run guard is count-based (`numTotalTests` vs recorded coverage entries),
  so an exactly offsetting pair of anomalies could in principle mask a partially-instrumented run.
- Coverage of source modules shared across test files relies on V8's `Debugger.enable`
  `scriptParsed` replay — standard behavior, but not yet pinned by a cross-file fixture.

## Part of a family

Three tools, one idea: answers grounded in what your tests actually execute — evidence an agent can't hallucinate. Pick by the question you're holding:

| Your question | Tool |
|---|---|
| "A test is failing — which line is the bug?" | [culprits](https://github.com/PrecisionUtilityGuild/culprits) — spectrum fault localization ([npm](https://www.npmjs.com/package/@precisionutilityguild/culprits)) |
| "Where is feature X implemented?" | [recon](https://github.com/PrecisionUtilityGuild/recon) — feature location by coverage diff ([npm](https://www.npmjs.com/package/@precisionutilityguild/recon)) |
| "My uncommitted diff broke the tests — which hunks?" | [diffbisect](https://github.com/PrecisionUtilityGuild/diffbisect) — delta debugging below commit granularity ([npm](https://www.npmjs.com/package/@precisionutilityguild/diffbisect)) |

MIT.
