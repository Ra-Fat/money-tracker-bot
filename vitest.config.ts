import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Two groups of tests ("projects"):
//   unit    : pure functions (parse, format, money, dates). Plain Node.js, fast.
//   workers : code that talks to D1. Runs inside the real Workers runtime
//             (workerd, via Miniflare) with a local, throw-away database.
export default defineConfig(async () => {
	// Read migrations/*.sql here (in Node), hand them to the tests as a binding,
	// and test/db/apply-migrations.ts creates the tables before the tests run.
	const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));

	return {
		test: {
			projects: [
				{
					test: {
						name: "unit",
						include: ["test/*.test.ts"],
						environment: "node",
					},
				},
				{
					plugins: [
						cloudflareTest({
							wrangler: { configPath: "./wrangler.jsonc" },
							miniflare: {
								bindings: {
									TEST_MIGRATIONS: migrations,
									// Fake values so tests never need (or see) your real secrets.
									BOT_TOKEN: "test-token",
									OWNER_ID: "1",
									WEBHOOK_SECRET: "test-secret",
								},
							},
						}),
					],
					test: {
						name: "workers",
						include: ["test/db/*.test.ts"],
						setupFiles: ["./test/db/apply-migrations.ts"],
					},
				},
			],
		},
	};
});
