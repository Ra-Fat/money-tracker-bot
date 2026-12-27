// Cloudflare's Cron Triggers call index.ts `scheduled` at the UTC times in
// wrangler.jsonc, and this picks the job by its cron string.

import { Bot } from "grammy";
import { CRONS } from "../config/constants";
import { phnomPenhDate } from "../domain/dates";
import { createServices } from "../services";
import type { JobContext } from "./job-context";
import { nightlyJob } from "./nightly.job";
import { paydayJob } from "./payday.job";
import { reminderJob } from "./reminder.job";

const JOBS: Record<string, (ctx: JobContext) => Promise<void>> = {
	[CRONS.reminder]: reminderJob,
	[CRONS.nightly]: nightlyJob,
	[CRONS.payday]: paydayJob,
};

// `scheduledTime` is when the job was SUPPOSED to run. We use it (not "now")
// so a job that starts a few seconds late at 23:59:59 still counts as today.
export async function runScheduled(cron: string, scheduledTime: number, env: Env): Promise<void> {
	const job = JOBS[cron];
	if (!job) return;
	const services = createServices(env.DB);
	const settings = await services.settings.get();
	if (!settings) return; // not set up yet: stay quiet
	await job({
		services,
		api: new Bot(env.BOT_TOKEN).api, // sending only, no getMe needed
		chatId: env.OWNER_ID.trim(),
		settings,
		today: phnomPenhDate(new Date(scheduledTime)),
	});
}
