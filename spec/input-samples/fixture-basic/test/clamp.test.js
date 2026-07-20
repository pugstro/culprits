import { describe, expect, test } from "vitest";
import { clamp } from "../src/stats.js";

describe("clamp", () => {
  test("value within bounds is unchanged", () => {
    expect(clamp(5, 0, 10)).toBe(5);
  });

  test("value below lower bound clamps to lo", () => {
    expect(clamp(-3, 0, 10)).toBe(0);
  });

  test("value above upper bound clamps to hi", () => {
    expect(clamp(42, 0, 10)).toBe(10);
  });
});
