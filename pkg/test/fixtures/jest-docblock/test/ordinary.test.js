const { value } = require("../src/value");

test("ordinary failing test is instrumented", () => {
  expect(value()).toBe(1);
});
