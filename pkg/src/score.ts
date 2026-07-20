/**
 * SBFL counters and suspiciousness scores.
 *
 * Per line: ef/ep = failing/passing tests covering it, nf/np = failing/passing
 * NOT covering it. DStar (*=2) is the primary ranking key (contract freeze
 * 2026-07-16); Ochiai is reported and used as the first tie-break.
 *
 *   DStar2 = ef^2 / (ep + nf)   ("inf" when ep + nf === 0, sorts above all finite)
 *   Ochiai = ef / sqrt((ef + nf) * (ef + ep))
 */

export interface Counters {
	ef: number;
	ep: number;
	nf: number;
	np: number;
}

// DStar2 is Infinity when its denominator is zero; callers serialize that as
// "inf" (JSON / human) and sort such lines above any finite DStar2.
export function ochiai(c: Counters): number {
	const denom = Math.sqrt((c.ef + c.nf) * (c.ef + c.ep));
	if (denom === 0) return 0;
	return c.ef / denom;
}

export function dstar2(c: Counters): number {
	const denom = c.ep + c.nf;
	if (denom === 0) return c.ef === 0 ? 0 : Number.POSITIVE_INFINITY;
	return (c.ef * c.ef) / denom;
}

export interface ScoredLine {
	file: string; // relative to project root, forward slashes
	line: number;
	source: string; // trimmed original source
	counters: Counters;
	ochiai: number;
	dstar2: number;
	failingTestIds: string[]; // sorted by id order (F1, F2, ...)
}

// Total order (contract freeze): DStar2 desc (`inf` above all finite), then
// Ochiai desc, then ef desc, then file path asc, then line asc. Infinity DStar2
// sorts above any finite value naturally under numeric compare.
export function compareLines(a: ScoredLine, b: ScoredLine): number {
	if (a.dstar2 !== b.dstar2) return b.dstar2 - a.dstar2;
	if (a.ochiai !== b.ochiai) return b.ochiai - a.ochiai;
	if (a.counters.ef !== b.counters.ef) return b.counters.ef - a.counters.ef;
	if (a.file !== b.file) return a.file < b.file ? -1 : 1;
	return a.line - b.line;
}
