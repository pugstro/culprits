import { describe, expect, test } from "vitest";
import { median } from "../src/stats.js";

describe("median", () => {
  test("odd length returns middle element", () => {
    expect(median([3, 1, 2])).toBe(2);
  });

  test("even length returns average of the two middle elements", () => {
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });

  test("two elements returns their average", () => {
    expect(median([4, 1])).toBe(2.5);
  });

  test("all-equal even-length array", () => {
    expect(median([2, 2, 2, 2])).toBe(2);
  });
});
