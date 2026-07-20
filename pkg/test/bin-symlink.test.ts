import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, test } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, "..", "dist", "cli.js");

// Regression: npm installs the bin as a node_modules/.bin symlink, so argv[1] is
// the symlink path while import.meta.url carries the real path. The entry-point
// guard must realpath argv[1], or `npx culprits` runs nothing and exits 0.
const ready = existsSync(CLI);
const tmp = mkdtempSync(join(tmpdir(), "culprits-symlink-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe.skipIf(!ready)("bin symlink invocation", () => {
	test("main() runs when cli.js is reached through a symlink", () => {
		const link = join(tmp, "culprits");
		symlinkSync(CLI, link);
		const res = spawnSync(process.execPath, [link, "--definitely-not-a-flag"], {
			cwd: tmp,
			encoding: "utf8",
		});
		expect(res.status).toBe(2);
		expect(res.stderr).toContain("unknown option");
	});
});
