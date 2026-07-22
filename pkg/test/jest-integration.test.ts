import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, "..", "dist", "cli.js");
const FIXTURES = join(HERE, "fixtures");
const ready = existsSync(CLI) && existsSync(join(HERE, "..", "node_modules", "jest"));

function run(fixture: string, args: string[] = []) {
	return spawnSync(process.execPath, [CLI, ...args], {
		cwd: join(FIXTURES, fixture),
		encoding: "utf8",
	});
}

describe.skipIf(!ready)("Jest runner adapter", () => {
	test("auto-detects Jest and ranks the known guilty JavaScript line", () => {
		const result = run("jest-basic", ["--json"]);
		expect(result.status).toBe(0);
		const report = JSON.parse(result.stdout);
		expect(report.runner).toBe("jest");
		expect(report.tests).toMatchObject({ total: 7, passed: 4, failed: 1, skipped: 2 });
		expect(report.failingTests[0].file).toBe("test/classify.test.js");
		expect(report.suspects[0]).toMatchObject({ file: "src/classify.js", line: 3 });
		expect(result.stderr).not.toContain("overlapping coverage windows");
	});

	test("maps Babel-transformed TypeScript coverage to the original line", () => {
		const result = run("jest-transformed", ["--runner", "jest", "--json"]);
		expect(result.status).toBe(0);
		const report = JSON.parse(result.stdout);
		expect(report.runner).toBe("jest");
		expect(report.suspects[0]).toMatchObject({ file: "src/adjust.ts", line: 3 });
	});

	test("refuses Jest projects configs", () => {
		const result = run("jest-projects");
		expect(result.status).toBe(1);
		expect(result.stderr).toContain("Jest projects config");
		expect(result.stdout).toBe("");
	});

	test("refuses a project-owned Jest coverage configuration with exit 2", () => {
		const result = run("jest-coverage");
		expect(result.status).toBe(2);
		expect(result.stderr).toContain("coverage");
		expect(result.stdout).toBe("");
	});

	test("refuses a configured custom Jest environment before running", () => {
		const result = run("jest-docblock", ["--runner", "jest", "--", "--config", "custom.config.cjs"]);
		expect(result.status).toBe(2);
		expect(result.stderr).toContain("custom/non-Node test environment");
		expect(result.stdout).toBe("");
	});

	test("refuses a partial run when a docblock environment bypasses instrumentation", () => {
		const result = run("jest-docblock", ["--runner", "jest"]);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain("per-file environment override or test retry");
		expect(result.stdout).toBe("");
	});

	test("refuses a non-circus Jest runner before running", () => {
		const result = run("jest-docblock", ["--runner", "jest", "--", "--config", "runner.config.cjs"]);
		expect(result.status).toBe(2);
		expect(result.stderr).toContain("does not use jest-circus");
		expect(result.stdout).toBe("");
	});

	test("refuses retry attempts that cannot be represented one-to-one", () => {
		const result = run("jest-retry", ["--runner", "jest"]);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain("test retry");
		expect(result.stdout).toBe("");
	});
});
