// Runs before the database tests.
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach } from "vitest";

// 1. Create the tables from migrations/*.sql (once per test file).
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

// 2. Empty every table before EACH test. Tests in one file share a database,
//    so without this, rows saved by one test would leak into the next.
beforeEach(async () => {
	await env.DB.batch(
		["expenses", "months", "settings", "no_spend_days", "conversation"].map((table) =>
			env.DB.prepare(`DELETE FROM ${table}`),
		),
	);
});
