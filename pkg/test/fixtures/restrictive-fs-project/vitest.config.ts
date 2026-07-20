import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
	server: {
		fs: {
			strict: true,
			allow: [fileURLToPath(new URL(".", import.meta.url))],
		},
	},
	test: { include: ["test/**/*.test.ts"] },
});
