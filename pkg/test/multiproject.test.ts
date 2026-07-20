import { describe, expect, test } from "vitest";
import { isMultiProject } from "../src/cli.js";

// isMultiProject flags only a genuine workspace / test.projects config — i.e.
// MORE THAN ONE resolved sub-project — which v1 refuses because the runner
// override does not propagate. A plain single config is one project even when it
// sets test.name (measured: es-toolkit / zustand name their single project), so a
// name alone must NOT flag it. Detection is purely on the resolved project count.
describe("isMultiProject", () => {
	test("plain single unnamed project is not multi-project", () => {
		expect(isMultiProject({ projects: [{ name: "" }] })).toBe(false);
	});

	test("single project with no name field is not multi-project", () => {
		expect(isMultiProject({ projects: [{ config: {} }] })).toBe(false);
	});

	test("a single NAMED project (test.name) is NOT multi-project", () => {
		// Freeze decision: a name alone does not make a config multi-project.
		expect(isMultiProject({ projects: [{ name: "mypkg" }] })).toBe(false);
		expect(isMultiProject({ projects: [{ config: { name: "mypkg" } }] })).toBe(false);
	});

	test("more than one project IS multi-project (named or not)", () => {
		expect(isMultiProject({ projects: [{ name: "a" }, { name: "b" }] })).toBe(true);
		expect(isMultiProject({ projects: [{ name: "" }, { name: "" }] })).toBe(true);
	});

	test("missing or non-array projects is not multi-project", () => {
		expect(isMultiProject({})).toBe(false);
		expect(isMultiProject({ projects: null })).toBe(false);
	});
});
