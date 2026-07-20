import { describe, expect, test } from "vitest";
import { mean, median, range } from "../src/stats.js";

describe("stats", () => {
  test("mean of three values", () => {
    expect(mean([1, 2, 3])).toBe(2);
  });

  test("mean of empty array is 0", () => {
    expect(mean([])).toBe(0);
  });

  test("range spans min to max", () => {
    expect(range([1, 5, 3])).toBe(4);
  });

  test("summary of six sensor readings", () => {
    const readings = [10, 12, 14, 16, 18, 20];
    expect(mean(readings)).toBe(15);
    expect(median(readings)).toBe(15);
  });
});
