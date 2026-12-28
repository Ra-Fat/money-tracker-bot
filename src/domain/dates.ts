const PHNOM_PENH_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function toKey(date: Date): string {
	return date.toISOString().slice(0, 10);
}

function fromKey(key: string): Date {
	return new Date(`${key}T00:00:00Z`);
}

export function phnomPenhDate(now: Date): string {
	return toKey(new Date(now.getTime() + PHNOM_PENH_OFFSET_MS));
}

export function addDays(key: string, days: number): string {
	return toKey(new Date(fromKey(key).getTime() + days * DAY_MS));
}

export function daysBetween(start: string, end: string): number {
	return Math.round((fromKey(end).getTime() - fromKey(start).getTime()) / DAY_MS) + 1;
}

function daysInMonth(year: number, month: number): number {
	return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad(n: number): string {
	return String(n).padStart(2, "0");
}

export function paydayInMonth(year: number, month: number, payday: number): string {
	const day = Math.min(payday, daysInMonth(year, month));
	return `${year}-${pad(month)}-${pad(day)}`;
}

function shiftMonth(year: number, month: number, delta: number): [number, number] {
	const index = year * 12 + (month - 1) + delta;
	return [Math.floor(index / 12), (index % 12) + 1];
}

export interface Period {
	start: string;
	end: string;
}

export function periodFor(date: string, payday: number): Period {
	const year = Number(date.slice(0, 4));
	const month = Number(date.slice(5, 7));
	const thisPayday = paydayInMonth(year, month, payday);

	let start: string;
	let nextPayday: string;
	if (date >= thisPayday) {
		const [ny, nm] = shiftMonth(year, month, 1);
		start = thisPayday;
		nextPayday = paydayInMonth(ny, nm, payday);
	} else {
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
