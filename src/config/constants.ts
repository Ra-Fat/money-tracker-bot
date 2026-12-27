// App-wide constants, in one place so they're easy to find and change.

// The starting rate from the brief: 4,000 riel = $1. `/rate` can change it later.
export const DEFAULT_RIEL_PER_DOLLAR = 4000;

// When the scheduled jobs run, in UTC (Cloudflare cron times are UTC).
// They MUST match "triggers.crons" in wrangler.jsonc. Phnom Penh is UTC+7:
//   9:00 PM  Phnom Penh = 14:00 UTC
//   11:59 PM Phnom Penh = 16:59 UTC
//   8:00 AM  Phnom Penh = 01:00 UTC
export const CRONS = {
	reminder: "0 14 * * *",
	nightly: "59 16 * * *",
	payday: "0 1 * * *",
} as const;

// The /rate command accepts this range of riel per $1.
export const RATE_MIN = 1000;
export const RATE_MAX = 20000;
