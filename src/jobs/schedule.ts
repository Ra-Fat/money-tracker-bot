import { JOB_TIMES_UTC, WINDOW_MINUTES, type JobName } from "../config/constants";
import { phnomPenhDate } from "../domain/dates";

export interface DueJob {
	job: JobName;
	forDate: string;
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export function dueJobs(now: number): DueJob[] {
	const due: DueJob[] = [];
	for (const [job, { hour, minute }] of Object.entries(JOB_TIMES_UTC) as [JobName, { hour: number; minute: number }][]) {
		const d = new Date(now);
		let start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour, minute);
		if (start > now) start -= DAY;
		if (now - start < WINDOW_MINUTES * MINUTE) due.push({ job, forDate: phnomPenhDate(new Date(start)) });
	}
	return due;
}
