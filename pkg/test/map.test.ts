import { describe, expect, test } from "vitest";
import { CoverageMapper, type VitestBridge } from "../src/map.js";

// A source file whose transform output is a simple, unambiguous string.
const URL = "file:///proj/src/mod.js";
const TRANSFORM_CODE = "function a(){return 1}\nfunction b(){return 2}\nexport {a,b}\n";

function bridge(): VitestBridge {
	return {
		transform: async () => ({ code: TRANSFORM_CODE, map: { version: 3, sources: ["mod.js"], mappings: "" } }),
		// The AST is never reached on the untrusted path; return a minimal Program.
		parseAst: async () => ({ type: "Program", body: [], sourceType: "module" }),
	};
}

const anyFunctions = [
	{ functionName: "a", isBlockCoverage: true, ranges: [{ startOffset: 0, endOffset: 10, count: 1 }] },
];

describe("untrusted mapping (MAJOR 2)", () => {
	test("matching the probe prefix but diverging later is untrusted", async () => {
		const longCode = `${"const prefix = 1;".repeat(5)}\nexport const answer = 42;\n`;
		const longBridge: VitestBridge = {
			transform: async () => ({ code: longCode }),
			parseAst: async () => ({ type: "Program", body: [], sourceType: "module" }),
		};
		const divergent = `${longCode.slice(0, 64)}DIFFERENT AFTER THE PROBE`;
		const mapper = new CoverageMapper(longBridge, new Map([[URL, divergent]]));
		const result = await mapper.coveredLines(URL, anyFunctions);
		expect(result.untrusted).toBe(true);
	});

	test("parse failures are untrusted rather than trusted-empty", async () => {
		const throwingBridge: VitestBridge = {
			transform: async () => ({ code: TRANSFORM_CODE }),
			parseAst: async () => {
				throw new Error("parse failed");
			},
		};
		const mapper = new CoverageMapper(throwingBridge, new Map([[URL, TRANSFORM_CODE]]));
		const result = await mapper.coveredLines(URL, anyFunctions);
		expect(result.untrusted).toBe(true);
	});

	test("divergent executed source (probe not found) is flagged untrusted, not ranked", async () => {
		// Executed source shares no 64-char prefix with the transform output —
		// e.g. a vite plugin rewrote the module. Offsets cannot be shifted safely.
		const executed = new Map<string, string>([[URL, "COMPLETELY DIFFERENT CODE THAT DOES NOT CONTAIN THE TRANSFORM"]]);
		const mapper = new CoverageMapper(bridge(), executed);
		const result = await mapper.coveredLines(URL, anyFunctions);
		expect(result.untrusted).toBe(true);
		expect(result.lines.size).toBe(0);
	});

	test("no captured executed source is treated as untrusted (cannot verify)", async () => {
		const mapper = new CoverageMapper(bridge(), new Map());
		const result = await mapper.coveredLines(URL, anyFunctions);
		expect(result.untrusted).toBe(true);
		expect(result.lines.size).toBe(0);
	});

	test("verified wrapper (transform output found at an offset) is trusted", async () => {
		// Executed = wrapper prefix + transform output; probe found at idx > 0.
		const executed = new Map<string, string>([[URL, `'use strict';(()=>{${TRANSFORM_CODE}})()`]]);
		const mapper = new CoverageMapper(bridge(), executed);
		const result = await mapper.coveredLines(URL, anyFunctions);
		expect(result.untrusted).toBe(false);
	});

	test("genuinely unwrapped module (executed starts with transform output) is trusted", async () => {
		const executed = new Map<string, string>([[URL, TRANSFORM_CODE]]);
		const mapper = new CoverageMapper(bridge(), executed);
		const result = await mapper.coveredLines(URL, anyFunctions);
		expect(result.untrusted).toBe(false);
	});
});
