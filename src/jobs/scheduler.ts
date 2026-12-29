import { Bot, GrammyError, type Api } from "grammy";
import { BATCH_SIZE, JOB_HISTORY_DAYS, MAX_BILLS_PER_RUN, type JobName } from "../config/constants";
import { UserDirectoryRepository, type JobRunStatus } from "../db/repositories/user-directory.repository";
import { addDays } from "../domain/dates";
import { createServices } from "../services";
import { DeferToNextRun, type JobContext, type RunBudget } from "./job-context";
import { nightlyJob } from "./nightly.job";
import { paydayJob } from "./payday.job";
import { recurringJob } from "./recurring.job";
import { reminderJob } from "./reminder.job";
import { dueJobs } from "./schedule";

const JOBS: Record<JobName, (ctx: JobContext) => Promise<void>> = {
	reminder: reminderJob,
	nightly: nightlyJob,
	payday: paydayJob,
	recurring: recurringJob,
};

export async function runScheduled(scheduledTime: number, env: Env): Promise<void> {
	const due = dueJobs(scheduledTime);
	if (due.length === 0) return;

	const directory = new UserDirectoryRepository(env.DB);
	const api = new Bot(env.BOT_TOKEN).api;
	const budget: RunBudget = { billsLeft: MAX_BILLS_PER_RUN };
	const now = new Date().toISOString();

	for (const { job, forDate } of due) {
		const userIds = await directory.dueUserIds(job, forDate, BATCH_SIZE);
		for (const userId of userIds) {
			const status = await runForUser(JOBS[job], { api, env, userId, today: forDate, budget });
			if (status === "deferred") break;
			await directory.recordRun(userId, job, forDate, status, now);
		}

		await directory.deleteRunsBefore(addDays(forDate, -JOB_HISTORY_DAYS));
	}
}

async function runForUser(
	job: (ctx: JobContext) => Promise<void>,
	{ api, env, userId, today, budget }: { api: Api; env: Env; userId: number; today: string; budget: RunBudget },
): Promise<JobRunStatus | "deferred"> {
	const services = createServices(env.DB, userId);
	try {
		const settings = await services.settings.get();
		if (!settings) return "done";
		const lang = (await services.preferences.language()) ?? "en";
		await job({ services, api, chatId: String(userId), settings, today, budget, lang });
		return "done";
	} catch (error) {
		if (error instanceof DeferToNextRun) return "deferred";
		if (error instanceof GrammyError && error.error_code === 403) {
			await services.settings.markBlocked();
			return "blocked";
		}
		console.error("Scheduled job failed for one user", error);
		return "failed";
	}
}
