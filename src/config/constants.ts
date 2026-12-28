// App-wide constants, in one place so they're easy to find and change.

// The starting rate from the brief: 4,000 riel = $1. `/rate` can change it later.
export const DEFAULT_RIEL_PER_DOLLAR = 4000;

// The scheduled messages. Cloudflare runs our cron every minute ("* * * * *"
// in wrangler.jsonc); each job is "due" for WINDOW_MINUTES after its start time
// and is sent in small batches until everyone has it. Times are UTC
// (Phnom Penh is UTC+7):
//   reminder  14:00 UTC =  9:00 PM Phnom Penh
//   nightly   16:59 UTC = 11:59 PM Phnom Penh
//   payday    01:00 UTC =  8:00 AM Phnom Penh
export const EVERY_MINUTE_CRON = "* * * * *";

export type JobName = "reminder" | "nightly" | "payday";

export const JOB_TIMES_UTC: Record<JobName, { hour: number; minute: number }> = {
	reminder: { hour: 14, minute: 0 },
	nightly: { hour: 16, minute: 59 },
	payday: { hour: 1, minute: 0 },
};

// How long after its start time a job keeps sending to people who don't have
// it yet. 60 runs x BATCH_SIZE people = 1,200 people per job.
export const WINDOW_MINUTES = 60;

// People handled per cron run. The free plan allows 50 outside requests
// (Telegram calls) per run; the nightly job makes up to 2 per person.
export const BATCH_SIZE = 20;

// Monthly PDF bills drawn per run (each costs a few ms of the 10 ms CPU limit);
// more wait for the next minute.
export const MAX_BILLS_PER_RUN = 2;

// job_runs rows older than this are deleted.
export const JOB_HISTORY_DAYS = 7;

// The /rate command accepts this range of riel per $1.
export const RATE_MIN = 1000;
export const RATE_MAX = 20000;

// Per person: at most this many messages/button taps per minute.
export const RATE_LIMIT_PER_MINUTE = 30;
