/**
 * Output formatting — human (default) and `--json`.
 *
 * Both are deterministic and free of timestamps, durations, and colour. Scores
 * print rounded: human via `toFixed(3)`, JSON via `Math.round(x * 1e4) / 1e4`
 * serialized as a bare number (trailing zeros drop, integers stay bare).
 */
import type { Counters, ScoredLine } from "./score.js";
import type { RunnerName } from "./adapters.js";

export interface FailingTest {
	id: string;
	file: string; // relative test path, forward slashes
	name: string;
}

export interface TestTotals {
	total: number;
	passed: number;
	failed: number;
	skipped: number;
}

export interface Report {
	runner?: RunnerName; // defaults to vitest for compatibility with v1 callers
	totals: TestTotals;
	failingTests: FailingTest[];
	ranked: ScoredLine[]; // already sorted, already sliced to top-N
	totalNonzero: number;
	truncated: boolean;
	rankedBy: "dstar2";
}

// A suspect line covered by ALL failing tests (nf === 0). Display-only marker —
// never a sort key or filter.
function coveredByAllFailing(c: Counters): boolean {
	return c.nf === 0;
}

// JSON number rounding: 4 decimals, natural serialization. Infinity -> "inf".
function roundScore(x: number): number | "inf" {
	if (!Number.isFinite(x)) return "inf";
	return Math.round(x * 1e4) / 1e4;
}

// Human score: fixed 3 decimals; Infinity -> "inf".
function humanScore(x: number): string {
	if (!Number.isFinite(x)) return "inf";
	return x.toFixed(3);
}

export function formatHuman(report: Report): string {
	const { totals, failingTests, ranked, totalNonzero } = report;
	const runner = report.runner ?? "vitest";
	const lines: string[] = [];
	lines.push(
		`culprits · runner: ${runner} · tests: ${totals.total} (${totals.passed} passed, ${totals.failed} failed)`,
	);
	lines.push("");
	lines.push("failing tests");
	for (const ft of failingTests) {
		lines.push(`  ${ft.id}  ${ft.file} > ${ft.name}`);
	}
	lines.push("");

	const shown = ranked.length;
	const suffix = report.truncated
		? `top ${shown} suspects (of ${totalNonzero} nonzero; ranked by ${report.rankedBy})`
		: `top ${shown} suspects (all lines with nonzero score; ranked by ${report.rankedBy})`;
	lines.push(suffix);

	let currentFile: string | null = null;
	let rank = 0;
	for (const s of ranked) {
		rank += 1;
		if (s.file !== currentFile) {
			lines.push("");
			lines.push(s.file);
			currentFile = s.file;
		}
		const evidence = s.failingTestIds.join(" ");
		// nf=0 badge: two spaces + literal "[all-fail]" appended after the ep field.
		const badge = coveredByAllFailing(s.counters) ? "  [all-fail]" : "";
		lines.push(
			`  #${rank}  L${s.line}  ochiai ${humanScore(s.ochiai)}  dstar2 ${humanScore(s.dstar2)}  ef ${s.counters.ef}/${totalF(s.counters)} (${evidence})  ep ${s.counters.ep}/${totalP(s.counters)}${badge}`,
		);
		lines.push(`        ${s.source}`);
	}

	return `${lines.join("\n")}\n`;
}

function totalF(c: Counters): number {
	return c.ef + c.nf;
}

function totalP(c: Counters): number {
	return c.ep + c.np;
}

// JSON is emitted by hand to match the golden's mixed layout exactly:
// top-level and per-record objects are pretty-printed at 2-space indent, but
// each suspect's `counters` object and `failingTests` array stay inline. A
// stock `JSON.stringify(_, null, 2)` cannot express that mix.
function j(value: string | number | boolean | ("inf")): string {
	return JSON.stringify(value);
}

export function formatJson(report: Report): string {
	const { totals, failingTests, ranked, totalNonzero, truncated, rankedBy } = report;
	const runner = report.runner ?? "vitest";
	const out: string[] = [];
	out.push("{");
	out.push(`  "version": 1,`);
	out.push(`  "tool": "culprits",`);
	out.push(`  "runner": ${j(runner)},`);
	out.push(`  "rankedBy": ${j(rankedBy)},`);
	out.push(`  "tests": {`);
	out.push(`    "total": ${totals.total},`);
	out.push(`    "passed": ${totals.passed},`);
	out.push(`    "failed": ${totals.failed},`);
	out.push(`    "skipped": ${totals.skipped}`);
	out.push(`  },`);

	if (failingTests.length === 0) {
		out.push(`  "failingTests": [],`);
	} else {
		out.push(`  "failingTests": [`);
		failingTests.forEach((ft, i) => {
			const comma = i === failingTests.length - 1 ? "" : ",";
			out.push(`    {`);
			out.push(`      "id": ${j(ft.id)},`);
			out.push(`      "file": ${j(ft.file)},`);
			out.push(`      "name": ${j(ft.name)}`);
			out.push(`    }${comma}`);
		});
		out.push(`  ],`);
	}

	if (ranked.length === 0) {
		out.push(`  "suspects": [],`);
	} else {
		out.push(`  "suspects": [`);
		ranked.forEach((s, i) => {
			const comma = i === ranked.length - 1 ? "" : ",";
			const inlineTests = `[${s.failingTestIds.map((id) => j(id)).join(", ")}]`;
			const c = s.counters;
			const inlineCounters = `{ "ef": ${c.ef}, "ep": ${c.ep}, "nf": ${c.nf}, "np": ${c.np} }`;
			out.push(`    {`);
			out.push(`      "rank": ${i + 1},`);
			out.push(`      "file": ${j(s.file)},`);
			out.push(`      "line": ${s.line},`);
			out.push(`      "source": ${j(s.source)},`);
			out.push(`      "ochiai": ${j(roundScore(s.ochiai))},`);
			out.push(`      "dstar2": ${j(roundScore(s.dstar2))},`);
			out.push(`      "counters": ${inlineCounters},`);
			out.push(`      "failingTests": ${inlineTests},`);
			out.push(`      "passingCovering": ${c.ep},`);
			out.push(`      "coveredByAllFailing": ${coveredByAllFailing(c)}`);
			out.push(`    }${comma}`);
		});
		out.push(`  ],`);
	}

	out.push(`  "totalNonzeroSuspects": ${totalNonzero},`);
	out.push(`  "truncated": ${truncated}`);
	out.push("}");
	return `${out.join("\n")}\n`;
}
