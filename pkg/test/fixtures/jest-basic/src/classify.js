function classify(value) {
  if (value < 0) return "negative";
  return value + 2;
}

module.exports = { classify };
