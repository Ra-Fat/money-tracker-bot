import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach } from "vitest";

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

beforeEach(async () => {
	await env.DB.batch(
		["expenses", "no_spend_days", "months", "settings", "conversation", "job_runs", "recurring", "preferences"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
	);
});
