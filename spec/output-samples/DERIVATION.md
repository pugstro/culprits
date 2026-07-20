# Golden derivation — fixture-basic

Hand-computed 2026-07-15 from the fixture at `../input-samples/fixture-basic/`. A reviewer
should be able to re-derive every number here from the fixture source alone. The pass/fail
pattern (11 tests: 8 pass, 3 fail) is verified by actually running the fixture; the
per-test line coverage below is derived by reading the code (straight-line functions, no
hidden branching), not measured — the future implementation measuring it is exactly what
the golden tests.

## Test inventory

Failing (3) — IDs used in the goldens:

| ID | Test | Lines of `src/stats.js` executed |
|----|------|----------------------------------|
| F1 | `test/median.test.js > median > even length returns average of the two middle elements` (`median([1,2,3,4])`) | 9, 10, 11, 12 |
| F2 | `test/median.test.js > median > two elements returns their average` (`median([4,1])`) | 9, 10, 11, 12 |
| F3 | `test/stats.test.js > stats > summary of six sensor readings` (`mean(...)` passes, then `median(...)` throws) | 2, 3, 4, 5, 9, 10, 11, 12 |

Passing (8):

| Test | Lines executed |
|------|----------------|
| `median > odd length returns middle element` (`median([3,1,2])`) | 9, 10, 11, 14 |
| `median > all-equal even-length array` (`median([2,2,2,2])`, coincidentally correct) | 9, 10, 11, 12 |
| `stats > mean of three values` | 2, 3, 4, 5 |
| `stats > mean of empty array is 0` (early return) | 2 |
| `stats > range spans min to max` | 24, 25 |
| `clamp > value within bounds is unchanged` | 18, 19, 20 |
| `clamp > value below lower bound clamps to lo` | 18 |
| `clamp > value above upper bound clamps to hi` | 18, 19 |

Notes on what counts as a coverable line (spec decisions, mirrored in the README):

- Only executable statements inside function bodies are ranked. Function declaration
  lines, closing braces, and blank lines are not statements.
- Module-scope lines are excluded in v1: a module evaluates once, on the first test that
  imports it, so per-test coverage deltas attribute module-scope code to an arbitrary
  test. Documented v1 limitation.
- F3 covers `mean`'s body because its `mean()` assertion executes (and passes) before the
  `median()` assertion throws — a failing test contributes its *entire* executed
  spectrum, not just the line that threw.

## Counter table

Totals: totalF = 3, totalP = 8. Per line: ef/ep = failing/passing tests covering the
line; nf = 3 − ef; np = 8 − ep.

Formulas: **Ochiai** = ef / √((ef+nf) · (ef+ep)) &nbsp;·&nbsp; **DStar2** = ef² / (ep + nf)

| Line | Code | ef | ep | nf | np | Ochiai | DStar2 |
|------|------|----|----|----|----|--------|--------|
| **12** | `return (sorted[mid] + sorted[mid + 1]) / 2;` **(BUG)** | 3 | 1 | 0 | 7 | 3/√(3·4) = **0.8660** | 9/1 = **9** |
| 9  | `const sorted = [...xs].sort((a, b) => a - b);` | 3 | 2 | 0 | 6 | 3/√(3·5) = 0.7746 | 9/2 = 4.5 |
| 10 | `const mid = Math.floor(sorted.length / 2);` | 3 | 2 | 0 | 6 | 0.7746 | 4.5 |
| 11 | `if (sorted.length % 2 === 0) {` | 3 | 2 | 0 | 6 | 0.7746 | 4.5 |
| 3  | `let total = 0;` | 1 | 1 | 2 | 7 | 1/√(3·2) = 0.4082 | 1/3 = 0.3333 |
| 4  | `for (const x of xs) total += x;` | 1 | 1 | 2 | 7 | 0.4082 | 0.3333 |
| 5  | `return total / xs.length;` | 1 | 1 | 2 | 7 | 0.4082 | 0.3333 |
| 2  | `if (xs.length === 0) return 0;` | 1 | 2 | 2 | 6 | 1/√(3·3) = 0.3333 | 1/4 = 0.25 |
| 14 | `return sorted[mid];` | 0 | 1 | 3 | 7 | 0 | 0 |
| 18 | `if (x < lo) return lo;` | 0 | 3 | 3 | 5 | 0 | 0 |
| 19 | `if (x > hi) return hi;` | 0 | 2 | 3 | 6 | 0 | 0 |
| 20 | `return x;` | 0 | 1 | 3 | 7 | 0 | 0 |
| 24 | `if (xs.length === 0) return 0;` | 0 | 1 | 3 | 7 | 0 | 0 |
| 25 | `return Math.max(...xs) - Math.min(...xs);` | 0 | 1 | 3 | 7 | 0 | 0 |

Lines with ef = 0 (Ochiai = 0) are never suspects and never appear in output.

## Resulting ranking (top 8 = all nonzero lines)

| Rank | Line | Ochiai | DStar2 |
|------|------|--------|--------|
| 1 | 12 (seeded bug) | 0.8660 | 9 |
| 2 | 9  | 0.7746 | 4.5 |
| 3 | 10 | 0.7746 | 4.5 |
| 4 | 11 | 0.7746 | 4.5 |
| 5 | 3  | 0.4082 | 0.3333 |
| 6 | 4  | 0.4082 | 0.3333 |
| 7 | 5  | 0.4082 | 0.3333 |
| 8 | 2  | 0.3333 | 0.25 |

**The seeded bug is the unique #1 by both Ochiai and DStar2.** Honest ties: ranks 2–4
(lines 9–11) share identical spectra, as do ranks 5–7 (lines 3–5). Tie order is
deterministic: **DStar2 desc (`"inf"` above all finite), then Ochiai desc, then ef desc,
then file path asc, then line number asc** — DStar2 became the primary sort at the
2026-07-16 contract freeze (see `../../notes/benchmark-2026-07-16.md`); in this fixture
the DStar2 order is identical to the Ochiai order, so the freeze changed labels
(`ranked by dstar2`, JSON `rankedBy`), not ranks. A zero denominator (ep + nf = 0)
reports DStar2 as `"inf"` — does not occur in this fixture.

**Badge rule (freeze addition):** suspects with nf = 0 (covered by *all* failing tests)
carry the `[all-fail]` marker in the human format and `"coveredByAllFailing": true` in
JSON. In this fixture that is lines 12, 9, 10, 11 (ef = 3 = total failing); the `mean`
lines (ef 1, nf 2) and line 2 carry no badge. Display only — never a sort key or filter.

## What separates the bug from its neighbors

Line 12 beats lines 9–11 purely on ep (1 vs 2): the passing odd-length median test walks
lines 9–11 but exits via line 14 before reaching the bug. Remove that one passing test
and 12 ties with 9–11 — which is the fixture's design point: SBFL's signal comes from
passing tests that *almost* cover the bug.
