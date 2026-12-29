export const DEFAULT_RIEL_PER_DOLLAR = 4000;

export const EVERY_MINUTE_CRON = "* * * * *";

export type JobName = "reminder" | "nightly" | "payday" | "recurring";

export const JOB_TIMES_UTC: Record<JobName, { hour: number; minute: number }> = {
	reminder: { hour: 14, minute: 0 },
	nightly: { hour: 16, minute: 59 },
	payday: { hour: 1, minute: 0 },
	recurring: { hour: 0, minute: 0 },
};

export const WINDOW_MINUTES = 60;

export const BATCH_SIZE = 20;

export const MAX_BILLS_PER_RUN = 2;

export const JOB_HISTORY_DAYS = 7;

export const RATE_MIN = 1000;
export const RATE_MAX = 20000;

export const RATE_LIMIT_PER_MINUTE = 30;
