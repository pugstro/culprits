# Seeded-bug benchmark — 2026-07-16 (contract-freeze evidence)

Method: mutation-operator single-line bugs seeded into real repos, one at a time, measured
by a shared harness (mutate → run culprits full-suite `--json --all` → also a scoped run →
byte-exact restore → append row). 7 repos: ts-repo-prep (operator's, 1275 tests, integration-
heavy) + 6 OSS clones (tinybench 197, tinypool 89, zustand 214, ohash 74, tinyexec 44,
es-toolkit 4426). 24 seeded bugs total; 19 rankable (see blind spot below). Raw rows:
scratchpad `fl-batch/results.jsonl` (session-local); per-repo details in worker reports.

## Aggregate (rankable trials: ochiai-rank / dstar2-rank, universe = nonzero suspects)

| trial | fails | universe | ochiai | dstar2 |
|---|---|---|---|---|
| tsrp-regex | 3 | 1499 | 82 | 19 |
| ohash-date-utc | 1 | 21 | 2 | 2 |
| ohash-diff-eq | 1 | 45 | 14 | 14 |
| ohash-sha-ch | 1 | 92 | 32 | 32 |
| tinyexec-sync-iter-pop | 1 | 44 | 4 | 4 |
| tinyexec-onerror-aborted | 1 | 94 | 2 | 2 |
| tinyexec-env-nodepath | 5 | 24 | 23 | 2 |
| estoolkit-chunk-ceil-floor | 6 | 37 | 1 | 1 |
| estoolkit-capitalize-charat | 39 | 56 | 1 | 1 |
| estoolkit-omit-skipfirst | 4 | 26 | 4 | 4 |
| tinypool-ismovable-flip | 6 | 209 | 10 | 9 |
| tinypool-queuesize-floor | 8 | 291 | 2 | 2 |
| tinypool-minthreads-fraction | 1 | 95 | 92 | 92 |
| tinybench-aad-dropped-abs | 2 | 48 | 9 | 9 |
| tinybench-throughput-flip | 7 | 266 | 16 | 12 |
| tinybench-warmup-default | 7 | 293 | 150 | 138 |
| zustand-listener-args | 9 | 97 | 21 | 19 |
| zustand-shallow-orand | 4 | 42 | 1 | 1 |
| zustand-persist-migrated-flip | 5 | 101 | 10 | 8 |

Top-10 hit rate: Ochiai 11/19 (58%), DStar2 12/19 (63%). Head-to-head: DStar2 better in 7,
tied in 12, worse in 0.

## Decisions this data drove (frozen 2026-07-16, operator-approved)

1. **DStar2 is the default ranking** (Ochiai secondary, both displayed). Never worse; rescued
   the worst Ochiai failures (82→19 integration-heavy; 23→2 and 150→138 high-traffic lines).
2. **nf = 0 is a badge (`[all-fail]` / `coveredByAllFailing`), never a sort or filter.** As an
   ordering it often won (5 vs 21, 9 vs 16, 58 vs 150), but tinypool-queuesize proved the
   cliff: one unrelated interfering failing test (repo runs `isolate: false`) gave the true
   bug nf = 1 and a hard nf=0 filter ejected it entirely while ochiai/dstar2 still ranked it #2.
3. **Scoping guidance** (in spec + skill): full suite first. Scoping helped broad-integration
   failures (150→14, 23→2, 82→8), hurt when it removed discriminating passing tests (9→35,
   5→17), and degenerated to tie-luck with a single failing test (rank 120).

## Systematic findings beyond ranking

- **Continuation-line blind spot: 5/24 seeded bugs (~20%) invisible** — bugs on continuation
  lines of multi-line statements never appear in the ranking (V8 attributes the statement to
  its opening line). Cases: tinyexec-sync-throw, tinyexec-onerror-flip, ohash-diff-flip,
  tinybench-variance-divisor, zustand-persist-version. v1.1 direction: statement-anchored
  attribution. Documented as a v1 limitation in the spec.
- **Single-failing-test trials are tie-floods**: rank ≈ position of the bug inside the failing
  test's exclusive-coverage region (measured 2, 14, 32, 92). No formula fixes this; only
  failing-test diversity does.
- **Well-tested utility libraries are the sweet spot**: es-toolkit (4426 tests) ranked the bug
  #1–#4 in all trials, full suite, 29–101 s wall.

## v1-blocking bugs the benchmark found in culprits itself (fixed in the freeze)

1. **vite `server.fs.allow` refuses the injected runner** when the target repo lives outside
   culprits' own workspace root (zustand, vite 7; reproduces under npm and pnpm). Fix:
   synthetic config injects `server.fs.allow` covering the runner's dist dir. Without this,
   `npx culprits` breaks on most strangers' repos.
2. **`isMultiProject` false positive**: a plain single vitest config that merely sets
   `test.name` was refused as a workspace (es-toolkit, zustand). Fix: named-single-project
   configs are not multi-project.

## Environment notes for docs/troubleshooting

- ohash: fresh clone needs `pnpm build` before tests pass (src self-imports via dist exports).
- tinybench: timing tests need `CI=1` under parallel machine load.
- tinypool: tests alias to built `dist/` (rankings in dist coordinates); code inside spawned
  workers gets no coverage (inspector session lives in the test process).
- es-toolkit: Yarn PnP — vitest itself needs `nodeLinker: node-modules`; repo's custom
  `exclude` collects node_modules tests under that linker (their config quirk, not ours).
- Overhead across repos: full-suite culprits run ≈ 1.05–1.5× a plain vitest run.
