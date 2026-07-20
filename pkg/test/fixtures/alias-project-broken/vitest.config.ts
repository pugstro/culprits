import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Intentionally broken: #src points at a directory that does not exist, so the
// test file's aliased import fails to COLLECT. Proves suspect's fail-loud guard.
export default defineConfig({
	resolve: {
		alias: { "#src": fileURLToPath(new URL("./does-not-exist", import.meta.url)) },
	},
	test: { include: ["test/**/*.test.ts"] },
});
