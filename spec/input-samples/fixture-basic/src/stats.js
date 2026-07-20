export function mean(xs) {
  if (xs.length === 0) return 0;
  let total = 0;
  for (const x of xs) total += x;
  return total / xs.length;
}

export function median(xs) {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid] + sorted[mid + 1]) / 2;
  }
  return sorted[mid];
}

export function clamp(x, lo, hi) {
  if (x < lo) return lo;
  if (x > hi) return hi;
  return x;
}

export function range(xs) {
  if (xs.length === 0) return 0;
  return Math.max(...xs) - Math.min(...xs);
}
