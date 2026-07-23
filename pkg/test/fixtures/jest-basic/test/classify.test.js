const { classify } = require("../src/classify");

describe("classify", () => {
  test("negative values", () => {
    expect(classify(-1)).toBe("negative");
  });

  test("positive values", () => {
    expect(classify(2)).toBe(3);
  });

  test.concurrent("first concurrent declaration is serialized", async () => {
    expect(classify(-2)).toBe("negative");
  });

  test.concurrent("second concurrent declaration is serialized", async () => {
    expect(classify(-3)).toBe("negative");
  });

  test.skip("skipped entry", () => {});
  test.todo("todo entry");
});
