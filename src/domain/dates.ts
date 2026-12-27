// Dates in Phnom Penh time (UTC+7). Cambodia has no daylight saving time,
// so "add 7 hours" is always correct.
//
// We pass dates around as "YYYY-MM-DD" text: it sorts correctly as text and is
// exactly what we store in the database.

const PHNOM_PENH_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// A Date's UTC calendar date as "YYYY-MM-DD".
function toKey(date: Date): string {
	return date.toISOString().slice(0, 10);
}

// "2026-12-26" -> a Date at midnight UTC on that day (for day arithmetic only).
function fromKey(key: string): Date {
	return new Date(`${key}T00:00:00Z`);
}

// The calendar date in Phnom Penh at the moment `now`.
// Shift the moment forward 7 hours, then read its UTC date:
// 23:30 UTC Dec 25 + 7h = 06:30 Dec 26 -> "2026-12-26".
export function phnomPenhDate(now: Date): string {
	return toKey(new Date(now.getTime() + PHNOM_PENH_OFFSET_MS));
}

// "2026-12-31" + 1 -> "2027-01-01". Works across months, years, leap days.
export function addDays(key: string, days: number): string {
	return toKey(new Date(fromKey(key).getTime() + days * DAY_MS));
}

// Number of days from `start` to `end`, counting both: same day = 1.
export function daysBetween(start: string, end: string): number {
	return Math.round((fromKey(end).getTime() - fromKey(start).getTime()) / DAY_MS) + 1;
}

// Days in a month (month is 1-12). Day 0 of the NEXT month = last day of this one.
function daysInMonth(year: number, month: number): number {
	return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad(n: number): string {
	return String(n).padStart(2, "0");
}

// The payday date in a given month. A payday of 31 in a 30-day month (or 29-31
// in February) becomes that month's last day.
export function paydayInMonth(year: number, month: number, payday: number): string {
	const day = Math.min(payday, daysInMonth(year, month));
	return `${year}-${pad(month)}-${pad(day)}`;
}

// The month before / after (year, month), handling December <-> January.
function shiftMonth(year: number, month: number, delta: number): [number, number] {
	const index = year * 12 + (month - 1) + delta;
	return [Math.floor(index / 12), (index % 12) + 1];
}

export interface Period {
	start: string; // payday (first day of the money month)
	end: string; // the day before the next payday (last day, inclusive)
}

// The money month that `date` belongs to: from the latest payday on or before
// `date`, to the day before the following payday.
export function periodFor(date: string, payday: number): Period {
	const year = Number(date.slice(0, 4));
	const month = Number(date.slice(5, 7));
	const thisPayday = paydayInMonth(year, month, payday);

	let start: string;
	let nextPayday: string;
	if (date >= thisPayday) {
		// Payday already came this month.
		const [ny, nm] = shiftMonth(year, month, 1);
		start = thisPayday;
		nextPayday = paydayInMonth(ny, nm, payday);
	} else {
		// Still before this month's payday: the period began last month.
		const [py, pm] = shiftMonth(year, month, -1);
		start = paydayInMonth(py, pm, payday);
		nextPayday = thisPayday;
	}
	return { start, end: addDays(nextPayday, -1) };
}

export function isPayday(date: string, payday: number): boolean {
	return periodFor(date, payday).start === date;
}

export function isDayBeforePayday(date: string, payday: number): boolean {
	return periodFor(date, payday).end === date;
}
