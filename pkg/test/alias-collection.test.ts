import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, "..", "dist", "cli.js");
const ALIAS_OK = join(HERE, "fixtures", "alias-project");
const ALIAS_BROKEN = join(HERE, "fixtures", "alias-project-broken");
const SKIPPED_FILE = join(HERE, "fixtures", "skipped-file-project");
const RESTRICTIVE_FS = join(HERE, "fixtures", "restrictive-fs-project");

// These fixtures are nested under pkg/, so `vitest` resolves via node's walk-up
// to pkg/node_modules — no per-fixture install needed. Skipped (not failed) if
// the CLI is not built yet, so the pure unit suite still runs in isolation.
const ready = existsSync(CLI) && existsSync(join(HERE, "..", "node_modules", "vitest", "vitest.mjs"));

function runSuspect(cwd: string) {
	return spawnSync(process.execPath, [CLI], { cwd, encoding: "utf8" });
}

describe.skipIf(!ready)("project config inheritance (BUG A)", () => {
	// The project's vitest.config.ts declares resolve.alias for #src. Under the
	// synthetic config, suspect must inherit it so the aliased import collects.
	test("alias in the project config resolves under suspect — the test is seen", () => {
		const res = runSuspect(ALIAS_OK);
		// The single test fails on purpose, so a ranking is produced (exit 0).
		expect(res.status).toBe(0);
		expect(res.stdout).toContain("tests: 1 (0 passed, 1 failed)");
		// The aliased source line is ranked, proving the file collected via #src.
		expect(res.stdout).toContain("src/calc.ts");
		// No collection error leaked into the report.
		expect(res.stdout).not.toContain("Cannot find module");
		expect(res.stderr).not.toContain("failed to collect");
	});
});

describe.skipIf(!ready)("fail-loud on incomplete collection (BUG B)", () => {
	// Same project but with a deliberately broken alias: the only test file fails
	// to COLLECT. suspect must refuse rather than print a ranking or green banner.
	test("broken alias → exit 1, refusal message, and NO ranking on stdout", () => {
		const res = runSuspect(ALIAS_BROKEN);
		expect(res.status).toBe(1);
		expect(res.stderr).toContain("failed to collect");
		// stdout must not carry a ranking or a green banner.
		expect(res.stdout).toBe("");
	});

	// Regression: a fully-skipped test file produces zero coverage records too,
	// but is NOT a collection error. The guard must classify it by vitest's JSON
	// report (skipped, not errored) and rank the real failing test — refusing here
	// was a false positive in the tool's primary scenario (real repo + failure).
	test("failing test + fully-skipped file → RANKS (exit 0), does not refuse", () => {
		const res = runSuspect(SKIPPED_FILE);
		expect(res.status).toBe(0);
		expect(res.stdout).toContain("tests: 1 (0 passed, 1 failed)");
		expect(res.stdout).toContain("src/calc.ts");
		expect(res.stderr).not.toContain("failed to collect");
	});
});

describe.skipIf(!ready)("server.fs.allow injection for the runner (vite 7 fix)", () => {
	// The fixture sets a strict `server.fs.allow` limited to its own directory.
	// The synthetic config must extend fs.allow with the runner's dist dir (merged,
	// so the project's own allow survives) or vite refuses to serve the runner.
	// NOTE: this fixture shares pkg/node_modules with the runner, so it verifies the
	// merge does not BREAK a restrictive-fs config; the true cross-workspace denial
	// seen on zustand (runner outside the target's workspace root) is covered by
	// live re-verification, not reproducible in a nested fixture.
	test("restrictive fs.allow config still ranks (runner served)", () => {
		const res = runSuspect(RESTRICTIVE_FS);
		expect(res.status).toBe(0);
		expect(res.stdout).toContain("tests: 1 (0 passed, 1 failed)");
		expect(res.stdout).toContain("src/calc.ts");
		expect(res.stderr).not.toContain("Cannot find module");
	});
});
