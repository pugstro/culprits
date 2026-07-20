#!/usr/bin/env node
/**
 * culprits — spectrum-based fault localization for vitest.
 *
 * Runs the project's suite once with per-test coverage, computes per-line
 * suspiciousness (DStar2 primary, Ochiai first tie-break), and prints a ranked
 * list of suspect lines with the failing tests covering each.
 *
 * Exit codes: 0 ranking produced · 1 runtime failure · 2 usage error /
 * no vitest / coverage.enabled conflict · 3 suite is green.
 */
import { readFileSync, realpathSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
	NoVitestError,
	SuspectSetupError,
	collect,
	loadVitestNodeApi,
	projectRootFrom,
	resolveVitest,
	type TestRecord,
} from "./collect.js";
import { type FailingTest, type Report, type TestTotals, formatHuman, formatJson } from "./format.js";
import { CoverageMapper, type VitestBridge } from "./map.js";
import { type Counters, type ScoredLine, compareLines, dstar2, ochiai } from "./score.js";

interface Options {
	json: boolean;
	top: number;
	all: boolean;
	passthrough: string[];
}

const USAGE = `culprits — spectrum-based fault localization for vitest

Usage: culprits [options] [-- <vitest args>]

Options:
  --json            Machine-readable output.
  -n, --top <N>     Number of suspect lines to show (default 10).
  --all             Show every line with a nonzero score.
  -h, --help        Show this help.

Everything after \`--\` is passed through to vitest (e.g. a file filter).`;

const COVERAGE_REFUSAL =
	"culprits: the project's own coverage is enabled (coverage.enabled). Running culprits alongside\n" +
	"the v8 coverage provider silently zeroes the official report. Disable coverage and re-run.\n";

// True when a vitest passthrough arg turns coverage on. `--coverage`,
// `--coverage=true`, and any `--coverage.<key>` (e.g. `--coverage.enabled`,
// `--coverage.provider=v8`) all enable it; only an explicit disable
// (`--coverage=false` / `--coverage.enabled=false`) does not.
export function passthroughEnablesCoverage(args: string[]): boolean {
	for (const arg of args) {
		if (arg === "--coverage" || arg === "--coverage=true") return true;
		if (arg.startsWith("--coverage.")) {
			const value = arg.includes("=") ? arg.slice(arg.indexOf("=") + 1) : "true";
			if (value !== "false") return true;
		}
	}
	return false;
}

function parseArgs(argv: string[]): Options | { help: true } | { error: string } {
	const opts: Options = { json: false, top: 10, all: false, passthrough: [] };
	let i = 0;
	while (i < argv.length) {
		const arg = argv[i];
		if (arg === "--") {
			opts.passthrough = argv.slice(i + 1);
			break;
		}
		if (arg === "--json") {
			opts.json = true;
		} else if (arg === "--all") {
			opts.all = true;
		} else if (arg === "-h" || arg === "--help") {
			return { help: true };
		} else if (arg === "-n" || arg === "--top") {
			const value = argv[i + 1];
			if (value == null) return { error: `${arg} requires a number` };
			const n = Number(value);
			if (!Number.isInteger(n) || n <= 0) return { error: `invalid value for ${arg}: ${value}` };
			opts.top = n;
			i += 1;
		} else if (arg?.startsWith("--top=")) {
			const n = Number(arg.slice("--top=".length));
			if (!Number.isInteger(n) || n <= 0) return { error: `invalid value for --top` };
			opts.top = n;
		} else {
			return { error: `unknown option: ${arg}` };
		}
		i += 1;
	}
	return opts;
}

function rel(root: string, absPath: string): string {
	return relative(root, absPath).split("\\").join("/");
}

// Assign F-ids to failing tests, ordered by (test file asc, declaration index).
function orderFailing(records: TestRecord[], root: string): { record: TestRecord; id: string; file: string }[] {
	const failing = records.filter((r) => r.state === "fail");
	const taskIndex = (r: TestRecord): number => {
		const m = r.id.match(/_(\d+)$/);
		return m ? Number(m[1]) : 0;
	};
	const fileOf = (r: TestRecord): string => (r.fileName ?? (r.file ? rel(root, r.file) : r.id)).split("\\").join("/");
	failing.sort((a, b) => {
		const fa = fileOf(a);
		const fb = fileOf(b);
		if (fa !== fb) return fa < fb ? -1 : 1;
		return taskIndex(a) - taskIndex(b);
	});
	return failing.map((record, i) => ({ record, id: `F${i + 1}`, file: fileOf(record) }));
}

async function main(): Promise<number> {
	const parsed = parseArgs(process.argv.slice(2));
	if ("error" in parsed) {
		process.stderr.write(`culprits: ${parsed.error}\n\n${USAGE}\n`);
		return 2;
	}
	if ("help" in parsed) {
		process.stdout.write(`${USAGE}\n`);
		return 0;
	}
	const opts = parsed;
	const root = projectRootFrom(process.cwd());

	// Ensure vitest is present before doing anything expensive.
	try {
		resolveVitest(root);
	} catch (err) {
		if (err instanceof NoVitestError) {
			process.stderr.write("culprits: no vitest found in this project (looked for the 'vitest' package).\n");
			return 2;
		}
		throw err;
	}

	// Passthrough can turn coverage on even when the project config leaves it off
	// (`suspect -- --coverage`), and collect() forwards passthrough to vitest. The
	// project-config guard below cannot see those flags, so refuse up front.
	if (passthroughEnablesCoverage(opts.passthrough)) {
		process.stderr.write(COVERAGE_REFUSAL);
		return 2;
	}

	// Build the vitest node bridge once — used to detect coverage.enabled and to
	// transform source files for offset->line mapping.
	const { createVitest, parseAstAsync } = await loadVitestNodeApi(root);
	const vitest = await createVitest("test", { watch: false, run: true });
	try {
		const rootProject = vitest.getRootProject();
		if (rootProject.config?.coverage?.enabled) {
			process.stderr.write(COVERAGE_REFUSAL);
			return 2;
		}

		// Multi-project / workspace configs (`test.projects`) are not supported in
		// v1: our runner is injected at the root `test.runner`, which vitest does
		// NOT propagate into sub-projects, so no per-test coverage is recorded and
		// nothing can be localized. Detect and refuse with an honest message rather
		// than mis-reporting it as a collection failure. (Verified: a `test.projects`
		// config yields named sub-projects; a plain single config does not.)
		if (isMultiProject(vitest)) {
			process.stderr.write(
				"culprits: this project uses a vitest workspace / test.projects config, which v1 does not\n" +
					"support — the per-test coverage runner cannot be injected into sub-projects. Run culprits\n" +
					"inside an individual project directory instead.\n",
			);
			return 1;
		}

		// The project's resolved config file (undefined when the project has none).
		// The synthetic config imports it and merges the suspect overrides on top,
		// so resolve.alias / plugins / test.include are inherited.
		const projectConfigFile: string | undefined = rootProject.vite?.config?.configFile;

		let collected: Awaited<ReturnType<typeof collect>>;
		try {
			collected = await collect(root, opts.passthrough, projectConfigFile);
		} catch (err) {
			if (err instanceof SuspectSetupError) {
				process.stderr.write(`culprits: ${err.message}\n`);
				return 1;
			}
			throw err;
		}
		const { records, executedSources, vitestExit, runnerUrl, erroredFiles } = collected;

		// Fail loud on incomplete collection — but only on POSITIVE evidence of a
		// collection error, not merely "zero records + nonzero exit". vitest's JSON
		// report marks a file as failed-with-zero-assertions when its suite failed
		// to import/compile; those files (and only those) make the run incomplete.
		// Fully-skipped files produce zero records too but are NOT errors, and a
		// suite with ordinary failing tests is the tool's whole purpose — neither
		// must trigger this refusal.
		if (erroredFiles.length > 0) {
			process.stderr.write(
				`culprits: ${erroredFiles.length} test file(s) failed to collect (import/config/syntax error), ` +
					"so the run is incomplete and any ranking would be unreliable:\n" +
					erroredFiles.map((f) => `  ${rel(root, f)}\n`).join("") +
					"Run vitest directly to see the errors, then re-run culprits once they resolve.\n",
			);
			return 1;
		}

		if (records.length === 0) {
			// No per-test coverage collected. Two distinct causes, same exit code
			// (1) but different messages: vitest ran cleanly yet no test matched,
			// vs. vitest failed/crashed before the runner could record anything.
			if (vitestExit === 0) {
				process.stderr.write(
					"culprits: vitest ran but no tests matched — nothing to localize.\n" +
						"(Check your test file filter, or run vitest directly to confirm tests exist.)\n",
				);
			} else {
				process.stderr.write(
					`culprits: vitest exited ${vitestExit} before any per-test coverage was recorded.\n` +
						"The suite likely failed to start (config/import error); run vitest directly to see why.\n",
				);
			}
			return 1;
		}

		const totals = tallyTotals(records);
		if (totals.failed === 0) {
			process.stdout.write(
				`culprits · runner: vitest · tests: ${totals.total} (${totals.passed} passed, 0 failed)\n\n` +
					"suite is green — nothing to localize.\n",
			);
			return 3;
		}

		const failingOrdered = orderFailing(records, root);
		const idByTaskId = new Map(failingOrdered.map((f) => [f.record.id, f.id]));
		// Files never ranked: the test files themselves and suspect's own runner
		// (both execute during the run but are not the code under test).
		const excludedUrls = new Set(
			records.map((r) => (r.file ? pathToFileURL(r.file).href : undefined)).filter((u): u is string => Boolean(u)),
		);
		excludedUrls.add(runnerUrl);

		const bridge: VitestBridge = {
			transform: async (url) => rootProject.vite.environments.ssr.transformRequest(url),
			parseAst: (code) => parseAstAsync(code),
		};
		const executed = new Map<string, string>(executedSources);
		const mapper = new CoverageMapper(bridge, executed);

		const unattributable = records.filter(
			(r) => r.outstanding > 0 && (r.state === "pass" || r.state === "fail"),
		).length;
		if (unattributable > 0) {
			process.stderr.write(
				`culprits: ${unattributable} test(s) ran with overlapping coverage windows (test.concurrent) and\n` +
					"could not be attributed; their coverage is excluded from the ranking.\n",
			);
		}

		const ranked = await buildRanking(records, mapper, excludedUrls, idByTaskId, totals, root, opts);

		if (ranked.untrustedFiles.length > 0) {
			process.stderr.write(
				`culprits: could not verify source-map alignment for ${ranked.untrustedFiles.length} file(s); ` +
					"excluded from the ranking to avoid mis-attributing lines:\n" +
					ranked.untrustedFiles.map((f) => `  ${f}\n`).join(""),
			);
		}
		// Every source file was untrusted — there is nothing safe to rank.
		if (ranked.trustedFileCount === 0 && ranked.untrustedFiles.length > 0) {
			process.stderr.write(
				"culprits: no source file could be mapped reliably (transform diverged from executed code).\n" +
					"Nothing safe to localize.\n",
			);
			return 1;
		}

		const report: Report = {
			totals,
			failingTests: buildFailingTests(failingOrdered),
			ranked: ranked.shown,
			totalNonzero: ranked.totalNonzero,
			truncated: ranked.truncated,
			rankedBy: "dstar2",
		};

		process.stdout.write(opts.json ? formatJson(report) : formatHuman(report));
		return 0;
	} finally {
		await vitest.close();
	}
}

// True when the project is a vitest workspace / test.projects setup with more
// than one resolved sub-project — the only case our root-level runner injection
// cannot serve. A plain single config counts as one project even when it sets
// `test.name` (measured: es-toolkit / zustand name their single project), so a
// name alone must NOT flag it as multi-project. Detection is purely on count.
// biome-ignore lint/suspicious/noExplicitAny: vitest node instance shape varies by version
export function isMultiProject(vitest: any): boolean {
	const projects: unknown = vitest?.projects;
	if (!Array.isArray(projects)) return false;
	return projects.length > 1;
}

function tallyTotals(records: TestRecord[]): TestTotals {
	let passed = 0;
	let failed = 0;
	let skipped = 0;
	for (const r of records) {
		if (r.state === "pass") passed += 1;
		else if (r.state === "fail") failed += 1;
		else if (r.state === "skip" || r.state === "todo") skipped += 1;
	}
	return { total: passed + failed + skipped, passed, failed, skipped };
}

function buildFailingTests(ordered: { record: TestRecord; id: string; file: string }[]): FailingTest[] {
	return ordered.map((f) => ({ id: f.id, file: f.file, name: f.record.name }));
}

interface RankingResult {
	shown: ScoredLine[];
	totalNonzero: number;
	truncated: boolean;
	untrustedFiles: string[]; // relative paths excluded because mapping is unverifiable
	trustedFileCount: number; // distinct source files that mapped cleanly
}

// Per source line: which test records covered it, split by outcome.
interface LineAccum {
	file: string; // relative path
	line: number;
	ef: number;
	ep: number;
	failingIds: string[];
}

async function buildRanking(
	records: TestRecord[],
	mapper: CoverageMapper,
	excludedUrls: Set<string>,
	idByTaskId: Map<string, string>,
	totals: TestTotals,
	root: string,
	opts: Options,
): Promise<RankingResult> {
	const accum = new Map<string, LineAccum>();
	const sourceCache = new Map<string, string[]>();
	const untrustedUrls = new Set<string>();
	const trustedUrls = new Set<string>();

	for (const record of records) {
		if (record.state !== "pass" && record.state !== "fail") continue;
		// A residual overlapping window (concurrent tests that maxConcurrency:1
		// did not serialize) makes this record's coverage unreliable — skip its
		// attribution rather than corrupt the counters. It was warned about above.
		if (record.outstanding > 0) continue;
		const failing = record.state === "fail";
		const fid = idByTaskId.get(record.id);
		for (const script of record.coverage) {
			if (excludedUrls.has(script.url)) continue; // never rank test files or the runner
			const result = await mapper.coveredLines(script.url, script.functions);
			if (result.untrusted) {
				// Offsets for this file cannot be verified — never rank it silently.
				untrustedUrls.add(script.url);
				continue;
			}
			trustedUrls.add(script.url);
			if (result.lines.size === 0) continue;
			const relPath = rel(root, urlToLocalPath(script.url));
			for (const line of result.lines) {
				const key = `${relPath}:${line}`;
				let entry = accum.get(key);
				if (!entry) {
					entry = { file: relPath, line, ef: 0, ep: 0, failingIds: [] };
					accum.set(key, entry);
				}
				if (failing) {
					entry.ef += 1;
					if (fid) entry.failingIds.push(fid);
				} else {
					entry.ep += 1;
				}
			}
		}
	}

	const totalF = totals.failed;
	const totalP = totals.passed;
	const scored: ScoredLine[] = [];
	for (const entry of accum.values()) {
		if (entry.ef === 0) continue; // lines with ef=0 are never suspects
		const counters: Counters = {
			ef: entry.ef,
			ep: entry.ep,
			nf: totalF - entry.ef,
			np: totalP - entry.ep,
		};
		scored.push({
			file: entry.file,
			line: entry.line,
			source: readSourceLine(sourceCache, root, entry.file, entry.line),
			counters,
			ochiai: ochiai(counters),
			dstar2: dstar2(counters),
			failingTestIds: sortFailingIds(entry.failingIds),
		});
	}

	scored.sort(compareLines);
	const totalNonzero = scored.length;
	const limit = opts.all ? scored.length : opts.top;
	const shown = scored.slice(0, limit);
	const untrustedFiles = [...untrustedUrls]
		.map((u) => rel(root, urlToLocalPath(u)))
		.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
	return {
		shown,
		totalNonzero,
		truncated: shown.length < totalNonzero,
		untrustedFiles,
		trustedFileCount: trustedUrls.size,
	};
}

function sortFailingIds(ids: string[]): string[] {
	return [...new Set(ids)].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
}

function urlToLocalPath(url: string): string {
	return url.startsWith("file://") ? fileURLToPath(url) : url;
}

function readSourceLine(cache: Map<string, string[]>, root: string, relPath: string, line: number): string {
	let lines = cache.get(relPath);
	if (!lines) {
		try {
			lines = readFileSync(join(root, relPath), "utf8").split("\n");
		} catch {
			lines = [];
		}
		cache.set(relPath, lines);
	}
	return (lines[line - 1] ?? "").trim();
}

// Only run when invoked as the CLI entry point, so the module's pure helpers
// (e.g. passthroughEnablesCoverage) can be imported by tests without a real run.
// argv[1] is realpath'd because npm installs the bin as a node_modules/.bin symlink,
// while import.meta.url always carries the resolved real path.
function argv1Href(): string | null {
	const argv1 = process.argv[1];
	if (argv1 == null) return null;
	try {
		return pathToFileURL(realpathSync(argv1)).href;
	} catch {
		return pathToFileURL(argv1).href;
	}
}
const invokedDirectly = import.meta.url === argv1Href();
if (invokedDirectly) {
	main()
		.then((code) => {
			process.exitCode = code;
		})
		.catch((err) => {
			process.stderr.write(`culprits: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
			process.exitCode = 1;
		});
}
