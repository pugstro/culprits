const { classify } = require("../src/classify");

test("a later suite still contributes passing evidence despite project bail", () => {
  expect(classify(-10)).toBe("negative");
});
