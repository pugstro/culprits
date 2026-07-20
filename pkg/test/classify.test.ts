import { describe, expect, test } from "vitest";
import { classifyErroredFiles } from "../src/collect.js";

// classifyErroredFiles reads vitest's JSON report and returns only the test
// files that failed to COLLECT (suite failed, zero assertions run), positively
// distinguishing them from skipped files and from ordinary failing tests.
describe("classifyErroredFiles", () => {
	test("failed suite with zero assertions is an errored (uncollected) file", () => {
		const report = {
			testResults: [{ name: "/p/test/broken.test.ts", status: "failed", assertionResults: [] }],
		};
		expect(classifyErroredFiles(report)).toEqual(["/p/test/broken.test.ts"]);
	});

	test("fully-skipped file (passed status, skipped assertions) is NOT errored", () => {
		const report = {
			testResults: [
				{ name: "/p/test/skip.test.ts", status: "passed", assertionResults: [{ status: "skipped" }] },
			],
		};
		expect(classifyErroredFiles(report)).toEqual([]);
	});

	test("ordinary failing test (failed status, assertions present) is NOT errored", () => {
		const report = {
			testResults: [
				{ name: "/p/test/fail.test.ts", status: "failed", assertionResults: [{ status: "failed" }] },
			],
		};
		expect(classifyErroredFiles(report)).toEqual([]);
	});

	test("mixed report returns only the genuinely uncollected files", () => {
		const report = {
			testResults: [
				{ name: "/p/a.test.ts", status: "failed", assertionResults: [{ status: "failed" }] }, // failing test
				{ name: "/p/b.test.ts", status: "passed", assertionResults: [{ status: "skipped" }] }, // skipped
				{ name: "/p/c.test.ts", status: "failed", assertionResults: [] }, // collection error
			],
		};
		expect(classifyErroredFiles(report)).toEqual(["/p/c.test.ts"]);
	});

	test("empty or missing testResults yields no errored files", () => {
		expect(classifyErroredFiles({})).toEqual([]);
		expect(classifyErroredFiles({ testResults: [] })).toEqual([]);
	});
});
