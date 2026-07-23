function adjust(value: number): number {
  if (value < 0) return 0;
  return value + 2;
}

module.exports = { adjust };
