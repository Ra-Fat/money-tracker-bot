// Pure time logic for the scheduled messages: given "now", which jobs are due
// and which Phnom Penh date is each one for?

import { JOB_TIMES_UTC, WINDOW_MINUTES, type JobName } from "../config/constants";
import { phnomPenhDate } from "../domain/dates";

export interface DueJob {
	job: JobName;
	forDate: string; // Phnom Penh date at the job's start time
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

// A job is due from its start time until WINDOW_MINUTES later. Its date is
// taken at the START time, so the 11:59 PM summary that is still being sent at
// 00:30 is for the day that just ended, not the new one.
export function dueJobs(now: number): DueJob[] {
	const due: DueJob[] = [];
	for (const [job, { hour, minute }] of Object.entries(JOB_TIMES_UTC) as [JobName, { hour: number; minute: number }][]) {
		const d = new Date(now);
		let start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour, minute);
		if (start > now) start -= DAY; // the most recent start at or before now
		if (now - start < WINDOW_MINUTES * MINUTE) due.push({ job, forDate: phnomPenhDate(new Date(start)) });
	}
	return due;
}
