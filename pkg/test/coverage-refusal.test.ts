import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, "..", "dist", "cli.js");
const FIXTURE = join(HERE, "..", "..", "spec", "input-samples", "fixture-basic");

// Integration: the passthrough coverage guard (MAJOR 1) must fire before vitest
// runs, so `suspect -- --coverage` refuses with exit 2 even though the project's
// own config leaves coverage disabled. Requires a built dist and the fixture's
// node_modules; skipped (not failed) if either is missing so the pure unit
// suite still runs in isolation.
const ready = existsSync(CLI) && existsSync(join(FIXTURE, "node_modules", "vitest"));

describe.skipIf(!ready)("coverage passthrough refusal (MAJOR 1)", () => {
	test("`-- --coverage` exits 2 with the refusal message", () => {
		const res = spawnSync(process.execPath, [CLI, "--", "--coverage"], {
			cwd: FIXTURE,
			encoding: "utf8",
		});
		expect(res.status).toBe(2);
		expect(res.stderr).toContain("coverage.enabled");
	});

	test("`-- --coverage.provider=v8` also exits 2", () => {
		const res = spawnSync(process.execPath, [CLI, "--", "--coverage.provider=v8"], {
			cwd: FIXTURE,
			encoding: "utf8",
		});
		expect(res.status).toBe(2);
	});
});
