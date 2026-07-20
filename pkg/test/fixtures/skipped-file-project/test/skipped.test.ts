import { describe, expect, test } from "vitest";

describe.skip("entirely skipped suite", () => {
	test("never runs", () => {
		expect(true).toBe(false);
	});
});
