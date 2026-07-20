# culprits

**Test fails, 40 lines changed — these 3 lines are the culprits.**

Spectrum-based fault localization (SBFL) for vitest, as a single command. `culprits`
runs your project's existing vitest suite once with per-test coverage, computes per-line
suspiciousness (lines covered disproportionately by failing vs. passing tests — DStar(\*=2)
primary, Ochiai as the first tie-break), and prints a small ranked list of suspect lines
with evidence: which failing tests hit each line. No config, no daemon, no API key, no LLM
calls — fully deterministic.

```
npx @precisionutilityguild/culprits
```

## Usage

Run from a repo that uses vitest:

```
culprits                 # human-readable ranked list (default top 10)
culprits --json          # machine format
culprits -n 20           # show the top 20
culprits --all           # every line with a nonzero score
culprits -- test/foo.js  # everything after -- is passed through to vitest
```

vitest's own reporter is written to stderr; the culprits report is the only thing on
stdout, so `culprits --json > out.json` and piping into an agent are byte-stable.

Lines covered by **all** failing tests (nf = 0) carry an `[all-fail]` badge in the human
output and `"coveredByAllFailing": true` in JSON — a display marker only, never a sort key.

## Exit codes

| Code | Meaning |
|------|---------|
| 0 | Ranking produced (≥1 failing test, coverage collected) |
| 1 | Runtime/internal failure (vitest crashed, no coverage collected) |
| 2 | Usage error (bad flags, no vitest in project, or the project's own `coverage.enabled` is on) |
| 3 | Suite is green — nothing to localize |

## How it works

A custom vitest runner (injected via a synthetic `--config` that imports your project's
own config and `mergeConfig`s the runner on top, so your resolve.alias / plugins /
test.include are inherited) snapshots `node:inspector` precise coverage around every
test. The per-test V8 byte offsets are mapped back to original source lines through
vitest's own transform pipeline plus `ast-v8-to-istanbul`. Per line it counts
failing/passing tests that cover it and ranks by DStar2, breaking ties with Ochiai.

If any test files fail to *collect* (a bad import, an unresolved alias, a syntax error),
culprits refuses rather than ranking a partial run — run vitest directly to see why.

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

## Limitations (v1)

- **vitest only** (jest is a future candidate).
- **Module-scope (top-level) code is not ranked** — it evaluates once at import time and
  is attributed to no single test.
- `test.concurrent` tests are serialized (`maxConcurrency: 1`) so their coverage can be
  attributed; any residual overlap is flagged and excluded.
- Coexisting with the project's own v8 `--coverage` silently zeroes the official report,
  so culprits refuses when `coverage.enabled` is set.
- **Vitest workspace / `test.projects` configs are not supported in v1** — the coverage
  runner is injected at the root and vitest does not propagate it into sub-projects, so
  culprits refuses; run it inside an individual project directory instead.

MIT.
