import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
	const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));

	return {
		test: {
			projects: [
				{
					test: {
						name: "unit",
						include: ["test/unit/**/*.test.ts"],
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

									BOT_TOKEN: "test-token",
									WEBHOOK_SECRET: "test-secret",
								},
							},
						}),
					],
					test: {
						name: "integration",
						include: ["test/integration/**/*.test.ts"],
						setupFiles: ["./test/integration/setup.ts"],
					},
				},
			],
		},
	};
});
