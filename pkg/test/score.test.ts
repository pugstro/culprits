import { describe, expect, test } from "vitest";
import { formatHuman, formatJson, type Report } from "../src/format.js";
import { type Counters, compareLines, dstar2, ochiai, type ScoredLine } from "../src/score.js";

describe("scores", () => {
	test("ochiai and dstar2 match the derivation for the seeded bug (line 12)", () => {
		const c: Counters = { ef: 3, ep: 1, nf: 0, np: 7 };
		expect(ochiai(c)).toBeCloseTo(0.8660254, 6);
		expect(dstar2(c)).toBe(9);
	});

	test("dstar2 is Infinity when ep + nf === 0", () => {
		expect(dstar2({ ef: 1, ep: 0, nf: 0, np: 1 })).toBe(Number.POSITIVE_INFINITY);
	});

	test("ochiai is 0 when ef is 0", () => {
		expect(ochiai({ ef: 0, ep: 3, nf: 3, np: 5 })).toBe(0);
	});
});

describe("tie ordering (dstar2 primary)", () => {
	const make = (line: number, o: number, d: number, ef: number): ScoredLine => ({
		file: "src/stats.js",
		line,
		source: "",
		counters: { ef, ep: 0, nf: 0, np: 0 },
		ochiai: o,
		dstar2: d,
		failingTestIds: [],
	});

	test("dstar2 is the primary key: higher dstar2 wins even when ochiai is lower", () => {
		const a = make(20, 0.5, 9, 1); // lower ochiai, higher dstar2
		const b = make(10, 0.9, 4, 1); // higher ochiai, lower dstar2
		expect([b, a].sort(compareLines)[0]).toBe(a);
	});

	test("infinite dstar2 sorts above finite", () => {
		const a = make(20, 0.5, Number.POSITIVE_INFINITY, 1);
		const b = make(10, 0.9, 5, 1);
		expect([b, a].sort(compareLines)[0]).toBe(a);
	});

	test("ochiai is the first tie-break when dstar2 ties", () => {
		const a = make(20, 0.9, 4.5, 3); // higher ochiai
		const b = make(10, 0.5, 4.5, 3); // lower ochiai
		expect([b, a].sort(compareLines)[0]).toBe(a);
	});

	test("identical spectra break ties by line number ascending", () => {
		const a = make(11, 0.775, 4.5, 3);
		const b = make(9, 0.775, 4.5, 3);
		expect([a, b].sort(compareLines).map((s) => s.line)).toEqual([9, 11]);
	});
});

describe("json encoding", () => {
	const report = (line: number, o: number, d: number, c: Counters): Report => ({
		totals: { total: 1, passed: 0, failed: 1, skipped: 0 },
		failingTests: [{ id: "F1", file: "t.test.js", name: "x" }],
		ranked: [
			{ file: "src/stats.js", line, source: "return 1;", counters: c, ochiai: o, dstar2: d, failingTestIds: ["F1"] },
		],
		totalNonzero: 1,
		truncated: false,
		rankedBy: "dstar2",
	});

	test("integer dstar2 serializes bare, trailing zeros drop", () => {
		const json = formatJson(report(12, 0.8660254, 9, { ef: 3, ep: 1, nf: 0, np: 7 }));
		expect(json).toContain('"ochiai": 0.866,');
		expect(json).toContain('"dstar2": 9,');
	});

	test("infinite dstar2 serializes as the string \"inf\"", () => {
		const json = formatJson(report(1, 1, Number.POSITIVE_INFINITY, { ef: 1, ep: 0, nf: 0, np: 1 }));
		expect(json).toContain('"dstar2": "inf",');
	});

	test("counters render inline", () => {
		const json = formatJson(report(1, 0.5, 1, { ef: 1, ep: 1, nf: 1, np: 1 }));
		expect(json).toContain('"counters": { "ef": 1, "ep": 1, "nf": 1, "np": 1 },');
	});

	test("runner field is parameterized for Jest", () => {
		const json = formatJson({
			...report(1, 1, 1, { ef: 1, ep: 0, nf: 0, np: 0 }),
			runner: "jest",
		});
		expect(json).toContain('"runner": "jest",');
	});
});

describe("human encoding", () => {
	test("infinite dstar2 renders as inf, scores use 3 decimals", () => {
		const out = formatHuman({
			totals: { total: 1, passed: 0, failed: 1, skipped: 0 },
			failingTests: [{ id: "F1", file: "t.test.js", name: "x" }],
			ranked: [
				{
					file: "src/a.js",
					line: 1,
					source: "return 1;",
					counters: { ef: 1, ep: 0, nf: 0, np: 1 },
					ochiai: 1,
					dstar2: Number.POSITIVE_INFINITY,
					failingTestIds: ["F1"],
				},
			],
			totalNonzero: 1,
			truncated: false,
			rankedBy: "dstar2",
		});
		expect(out).toContain("ochiai 1.000  dstar2 inf");
	});

	test("header brands as culprits and ranks by dstar2", () => {
		const out = formatHuman(badgeReport({ ef: 1, ep: 0, nf: 0, np: 1 }));
		expect(out.startsWith("culprits · runner: vitest ·")).toBe(true);
		expect(out).toContain("ranked by dstar2");
	});

	test("header reports the selected Jest runner", () => {
		const out = formatHuman({ ...badgeReport({ ef: 1, ep: 0, nf: 0, np: 1 }), runner: "jest" });
		expect(out.startsWith("culprits · runner: jest ·")).toBe(true);
	});
});

// A one-suspect report for badge tests, with the given counters.
function badgeReport(c: Counters): Report {
	return {
		totals: { total: 1, passed: 0, failed: 1, skipped: 0 },
		failingTests: [{ id: "F1", file: "t.test.js", name: "x" }],
		ranked: [
			{
				file: "src/a.js",
				line: 1,
				source: "return 1;",
				counters: c,
				ochiai: 1,
				dstar2: 9,
				failingTestIds: ["F1"],
			},
		],
		totalNonzero: 1,
		truncated: false,
		rankedBy: "dstar2",
	};
}

describe("all-fail badge (nf === 0)", () => {
	test("human line appends '  [all-fail]' after ep when nf === 0", () => {
		const out = formatHuman(badgeReport({ ef: 3, ep: 1, nf: 0, np: 7 }));
		// totalF = ef+nf = 3, totalP = ep+np = 8 → "ef 3/3 (F1)  ep 1/8  [all-fail]"
		expect(out).toContain("ep 1/8  [all-fail]");
	});

	test("human line has no badge when nf > 0", () => {
		const out = formatHuman(badgeReport({ ef: 1, ep: 1, nf: 2, np: 7 }));
		expect(out).not.toContain("[all-fail]");
	});

	test("json sets coveredByAllFailing true when nf === 0, after passingCovering", () => {
		const json = formatJson(badgeReport({ ef: 3, ep: 1, nf: 0, np: 7 }));
		expect(json).toContain('"passingCovering": 1,\n      "coveredByAllFailing": true');
	});

	test("json sets coveredByAllFailing false when nf > 0", () => {
		const json = formatJson(badgeReport({ ef: 1, ep: 1, nf: 2, np: 7 }));
		expect(json).toContain('"coveredByAllFailing": false');
	});
});
