import { expect, test } from "vitest";
import { triple } from "../src/calc.ts";

test("triple is wrong on purpose", () => {
	expect(triple(2)).toBe(999);
});
