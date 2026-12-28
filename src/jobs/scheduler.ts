// Cloudflare's Cron Triggers call index.ts `scheduled` at the UTC times in
// wrangler.jsonc, and this picks the job by its cron string, then runs it for
// every active user, each with their own services.

import { Bot, GrammyError } from "grammy";
import { CRONS } from "../config/constants";
import { UserDirectoryRepository } from "../db/repositories/user-directory.repository";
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
	const api = new Bot(env.BOT_TOKEN).api; // sending only, no getMe needed
	const today = phnomPenhDate(new Date(scheduledTime));
	const userIds = await new UserDirectoryRepository(env.DB).activeUserIds();
	for (const userId of userIds) {
		await runForUser(job, { api, today, userId, env });
	}
}

// One user's job. A failure for one person (they blocked the bot, Telegram had
// a hiccup) is logged and never stops the others.
async function runForUser(
	job: (ctx: JobContext) => Promise<void>,
	{ api, today, userId, env }: { api: Bot["api"]; today: string; userId: number; env: Env },
): Promise<void> {
	const services = createServices(env.DB, userId);
	try {
		const settings = await services.settings.get();
		if (!settings) return;
		// In a private chat, the chat id is the person's user id.
		await job({ services, api, chatId: String(userId), settings, today });
	} catch (error) {
		if (error instanceof GrammyError && error.error_code === 403) {
			await services.settings.markBlocked(); // they blocked the bot: stop messaging them
			return;
		}
		console.error(`Scheduled job failed for one user`, error);
	}
}
