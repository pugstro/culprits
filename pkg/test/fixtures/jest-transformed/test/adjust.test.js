const { adjust } = require("../src/adjust");

describe("adjust", () => {
  test("clamps negative values", () => {
    expect(adjust(-1)).toBe(0);
  });

  test("increments positive values", () => {
    expect(adjust(2)).toBe(3);
  });
});
