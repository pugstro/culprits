import { describe, expect, test } from "vitest";
import { resolveTestRunnerBase } from "../src/runner.js";

// The runner base-class resolution must work across vitest versions:
//   - 4.1+: root `TestRunner` export exists (preferred, non-deprecated).
//   - 4.0.x: root `TestRunner` is undefined; only `vitest/runners`'
//     `VitestTestRunner` exists.
// resolveTestRunnerBase takes an injected loader so we can present either module
// shape without importing real vitest builds.
class FakeRootRunner {}
class FakeRunnersRunner {}

function loaderFor(shapes: Record<string, unknown>) {
	return async (specifier: string) => {
		if (specifier in shapes) return shapes[specifier];
		throw new Error(`Cannot find module '${specifier}'`);
	};
}

describe("resolveTestRunnerBase", () => {
	test("prefers root TestRunner when present (vitest 4.1+)", async () => {
		const base = await resolveTestRunnerBase(
			loaderFor({
				vitest: { TestRunner: FakeRootRunner },
				"vitest/runners": { VitestTestRunner: FakeRunnersRunner },
			}),
		);
		expect(base).toBe(FakeRootRunner);
	});

	test("falls back to VitestTestRunner when root export is undefined (vitest 4.0.x)", async () => {
		const base = await resolveTestRunnerBase(
			loaderFor({
				vitest: { TestRunner: undefined },
				"vitest/runners": { VitestTestRunner: FakeRunnersRunner },
			}),
		);
		expect(base).toBe(FakeRunnersRunner);
	});

	test("falls back when importing 'vitest' root throws", async () => {
		const base = await resolveTestRunnerBase(
			loaderFor({
				"vitest/runners": { VitestTestRunner: FakeRunnersRunner },
			}),
		);
		expect(base).toBe(FakeRunnersRunner);
	});

	test("throws a clear error when neither export exists", async () => {
		await expect(
			resolveTestRunnerBase(
				loaderFor({
					vitest: {},
					"vitest/runners": {},
				}),
			),
		).rejects.toThrow(/could not resolve vitest's TestRunner base class/);
	});
});
