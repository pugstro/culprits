import { describe, expect, test } from "vitest";
import { passthroughEnablesCoverage } from "../src/cli.js";

describe("passthroughEnablesCoverage", () => {
	test("bare --coverage enables", () => {
		expect(passthroughEnablesCoverage(["--coverage"])).toBe(true);
	});

	test("--coverage=true enables", () => {
		expect(passthroughEnablesCoverage(["--coverage=true"])).toBe(true);
	});

	test("--coverage.enabled enables", () => {
		expect(passthroughEnablesCoverage(["--coverage.enabled"])).toBe(true);
	});

	test("--coverage.provider=v8 enables", () => {
		expect(passthroughEnablesCoverage(["--coverage.provider=v8"])).toBe(true);
	});

	test("mixed with other flags still detected", () => {
		expect(passthroughEnablesCoverage(["test/foo.js", "--coverage", "--reporter=dot"])).toBe(true);
	});

	test("--coverage=false does not enable", () => {
		expect(passthroughEnablesCoverage(["--coverage=false"])).toBe(false);
	});

	test("--coverage.enabled=false does not enable", () => {
		expect(passthroughEnablesCoverage(["--coverage.enabled=false"])).toBe(false);
	});

	test("no coverage flags", () => {
		expect(passthroughEnablesCoverage(["test/foo.js", "--reporter=dot"])).toBe(false);
	});
});
