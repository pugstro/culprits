# fixture-basic

Smallest end-to-end fixture for `suspect`: one seeded bug, a test suite whose pass/fail +
coverage pattern makes the SBFL ranking nontrivial, and a hand-derivable golden.

## Run it

```
npm install && npx vitest run
```

Expected result (verified 2026-07-15, vitest 4.1.10, Node 22 — the same versions the
mechanism spike was validated on): **11 tests — 8 pass, 3 fail.**

Failing tests, all caused by the same seeded line:

- `test/median.test.js > median > even length returns average of the two middle elements`
- `test/median.test.js > median > two elements returns their average`
- `test/stats.test.js > stats > summary of six sensor readings`

## The seeded bug

`src/stats.js` **line 12**, inside `median()`'s even-length branch:

```js
return (sorted[mid] + sorted[mid + 1]) / 2;   // BUG: should be sorted[mid - 1] + sorted[mid]
```

Off-by-one on the two middle indices. Odd-length arrays never reach this line, so all
odd-median tests pass.

## Why the ranking comes out the way it does

The suite is engineered so the four SBFL counters differ across lines:

- **Line 12 (the bug) ranks #1**: all 3 failing tests execute it, and only **one** passing
  test does — `median > all-equal even-length array` ([2,2,2,2]), a deliberate
  *coincidental correctness* case (the off-by-one still returns 2 when all elements are
  equal). ef=3, ep=1 → Ochiai 0.866.
- **Lines 9–11 (rest of `median`'s executed path) tie at #2–#4**: also covered by all 3
  failing tests, but by **two** passing tests (the odd-length test walks lines 9–11 then
  exits via line 14, skipping the bug). ef=3, ep=2 → Ochiai 0.775. This tie is expected
  and honest — SBFL cannot separate lines with identical coverage spectra.
- **`mean`'s body (lines 3–5) shows up mid-list**: the failing `summary of six sensor
  readings` test calls `mean()` *before* its `median()` assertion throws, so `mean`'s
  lines get ef=1 — innocent code dragged in by a failing test's coverage, exactly the
  noise a real run produces. ef=1, ep=1 → Ochiai 0.408.
- **`clamp` / `range` lines score 0** (covered only by passing tests) and line 14
  (`median`'s odd-branch return) scores 0 — they must not appear in the output at all.

Full counter table and arithmetic: `../../output-samples/DERIVATION.md`.
Goldens: `../../output-samples/fixture-basic.txt` and `fixture-basic.json`.
