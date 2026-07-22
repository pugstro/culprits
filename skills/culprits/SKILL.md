---
name: culprits
description: >-
  Invoke when a Vitest or Jest test is failing during a coding session and the cause isn't obvious from the assertion message — especially "big diff, small failure" situations where a change touched many lines but one test broke. Runs `npx @precisionutilityguild/culprits --json` in the project root to get a ranked list of suspect source lines (spectrum-based fault localization) so you debug the top suspects instead of re-reading the whole diff. Thin wrapper around the CLI; deterministic, no LLM, no config, no index.
---

# Culprits

`culprits` runs the project's existing Vitest or Jest suite once with per-test coverage and ranks
the source lines most likely to be the bug — the lines covered disproportionately by
failing vs. passing tests (DStar2 score primary, Ochiai as the first tie-break). It is a
deterministic instrument: **it does the coverage math, you bring the reasoning.** No
daemon, no index, no API key.

## When to reach for it

A Vitest or Jest test fails and the cause is **not** obvious from the assertion message. The sweet
spot is "big diff, small failure": a change touched dozens of lines and one test went red.
Reach for `culprits` before re-reading every changed file — the ranking shortlists the
culprit from the execution facts you'd otherwise reconstruct by hand.

Skip it when the assertion message already names the bug, or when the suite is green
(nothing to localize).

## Run it

From the repo root:

```
npx @precisionutilityguild/culprits --json
```

Use `--json` for machine reading. Pass a file filter through to the selected runner after `--`
(e.g. `npx @precisionutilityguild/culprits --json -- test/median.test.js`) to scope the run. `-n <N>` /
`--top <N>` sets how many suspects to return (default 10); `--all` dumps every nonzero
line — don't (see below). Runner detection is automatic; use `--runner vitest|jest` only
when the repo contains both or detection is otherwise ambiguous.

**Run the full suite first.** Passing tests are the discriminator — scoping them away is
how rankings get *worse*, not better (measured, `notes/benchmark-2026-07-16.md`):

- **Scope only** when the failing tests are integration-style with broad *unique*
  coverage and the full-suite top is dominated by that broad coverage — scoping then
  sharpens it (measured rank improvements 150→14, 23→2, 82→8).
- **Do not scope** when it would remove discriminating passing tests — that degrades the
  ranking (measured 9→35, 5→17).
- **Never scope down to a single failing test:** with no near-miss passing tests the
  whole executed slice ties and rank becomes tie-luck (measured rank 120).

Branch on the **exit code** — it is the contract, not the stdout:

| Exit | Meaning | What to do |
|------|---------|------------|
| 0 | Ranking produced (≥1 failing test, coverage collected) | Read the suspects, debug the top ones. |
| 3 | Suite is green — nothing to localize | Stop; there's no failure to chase. |
| 2 | Usage error / refusal (bad flags, missing selected runner, or project `--coverage` is enabled) | Tell the user the reason; don't fight it — project coverage must be off for `culprits` to run. |
| 1 | Runtime failure (runner crashed, coverage collection failed, or some test files failed to *collect* — bad import/alias/syntax) | Fall back to normal debugging; surface stderr and run the selected runner directly to fix collection first. |

## Read the ranking

On exit 0, the JSON gives `failingTests` (id/file/name) and `suspects[]`, each with
`file`, `line`, `dstar2` (the ranking key), `ochiai`, `counters`, `coveredByAllFailing`
(true when the line is hit by every failing test), and the `failingTests` IDs covering
that line.

- **Start at #1, but treat same-score ties as one unit.** Lines in the same executed
  function score identically and are genuinely indistinguishable — investigate the tied
  group together, not line 1 over line 2.
- **The ranking is evidence, not a verdict.** `failingTests` on a suspect tells you which
  red tests exercise that line; use it to confirm the line is really on the failing path
  before you edit.
- **If the top suspects are all test-setup or helpers**, the bug may be in the fixture,
  not the source under test — check the harness before rewriting product code.
- **Don't dump the full ranking into context.** The top handful is the signal; a long tail
  of low-score lines is noise that degrades reasoning (this is why the default is small
  and `--all` exists only for the rare manual case). Read a few, not fifty.

## Limitations to respect

- **Vitest 4+ and Jest 30+ only.** No mocha or node:test.
- **Multi-project configs are refused.** Run inside one Vitest/Jest project directory.
- **Transformed Jest code needs source maps.** Unverifiable files are excluded rather
  than assigned guessed source lines.
- **Jest uses jest-circus plus the default Node environment.** Custom/per-file environments
  and retries may be refused when they prevent complete one-record-per-test attribution.
- **`test.concurrent` tests get serialized** (or flagged unattributable); attribution
  can't be recovered for genuinely concurrent runs.
- **Module-scope (top-level) lines aren't attributed** — a bug in import-time code won't
  appear in the ranking. If the failure is about module initialization, localize by hand.

The tool is honest about its own ceiling: with a single failing test and no near-miss
passing tests, everything that test touched ties. A wide tie is a fact, not a defect —
read it as "the ranking can't narrow this further," and debug the slice directly.
