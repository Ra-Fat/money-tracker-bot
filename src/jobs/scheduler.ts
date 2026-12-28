// Cloudflare runs index.ts `scheduled` every minute. Each run:
//   1. works out which scheduled messages are due right now (schedule.ts),
//   2. for each, takes the next BATCH_SIZE people who don't have it yet,
//   3. runs the job for each person with their own services,
//   4. records it in job_runs, so nobody gets the same message twice.
// Small batches keep every run inside the free plan's limits (50 Telegram
// calls and 10 ms of CPU per run); a job keeps going for WINDOW_MINUTES until
// everyone has it.

import { Bot, GrammyError, type Api } from "grammy";
import { BATCH_SIZE, JOB_HISTORY_DAYS, MAX_BILLS_PER_RUN, type JobName } from "../config/constants";
import { UserDirectoryRepository, type JobRunStatus } from "../db/repositories/user-directory.repository";
import { addDays } from "../domain/dates";
import { createServices } from "../services";
import { DeferToNextRun, type JobContext, type RunBudget } from "./job-context";
import { nightlyJob } from "./nightly.job";
import { paydayJob } from "./payday.job";
import { reminderJob } from "./reminder.job";
import { dueJobs } from "./schedule";

const JOBS: Record<JobName, (ctx: JobContext) => Promise<void>> = {
	reminder: reminderJob,
	nightly: nightlyJob,
	payday: paydayJob,
};

// `scheduledTime` is the minute this run was SUPPOSED to start (Cloudflare
// gives it to us), so a run that starts a few seconds late still counts as
// that minute.
export async function runScheduled(scheduledTime: number, env: Env): Promise<void> {
	const due = dueJobs(scheduledTime);
	if (due.length === 0) return; // most minutes of the day: nothing to do, no database calls

	const directory = new UserDirectoryRepository(env.DB);
	const api = new Bot(env.BOT_TOKEN).api; // sending only, no getMe needed
	const budget: RunBudget = { billsLeft: MAX_BILLS_PER_RUN };
	const now = new Date().toISOString();

	for (const { job, forDate } of due) {
		const userIds = await directory.dueUserIds(job, forDate, BATCH_SIZE);
		for (const userId of userIds) {
			const status = await runForUser(JOBS[job], { api, env, userId, today: forDate, budget });
			if (status === "deferred") break; // out of budget: the rest go next minute
			await directory.recordRun(userId, job, forDate, status, now);
		}
		// Keep job_runs small: forget runs older than a week.
		await directory.deleteRunsBefore(addDays(forDate, -JOB_HISTORY_DAYS));
	}
}

// One person's job. A failure for one person is logged and never stops the
// others; it is recorded too, so a broken account can't block the queue.
async function runForUser(
	job: (ctx: JobContext) => Promise<void>,
	{ api, env, userId, today, budget }: { api: Api; env: Env; userId: number; today: string; budget: RunBudget },
): Promise<JobRunStatus | "deferred"> {
	const services = createServices(env.DB, userId);
	try {
		const settings = await services.settings.get();
		if (!settings) return "done"; // deleted their data a moment ago
		await job({ services, api, chatId: String(userId), settings, today, budget });
		return "done";
	} catch (error) {
		if (error instanceof DeferToNextRun) return "deferred";
		if (error instanceof GrammyError && error.error_code === 403) {
			await services.settings.markBlocked(); // they blocked the bot: stop messaging them
			return "blocked";
		}
		console.error("Scheduled job failed for one user", error);
		return "failed";
	}
}
