import type { Recurring } from "../models";
import { addDays } from "./dates";

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function weekdayOf(date: string): number {
	return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function dayOfMonth(date: string): number {
	return Number(date.slice(8, 10));
}

function daysInMonth(date: string): number {
	return new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).getUTCDate();
}

export function isDueOn(r: Pick<Recurring, "every" | "day">, date: string): boolean {
	if (r.every === "week") return weekdayOf(date) === r.day;
	return dayOfMonth(date) === Math.min(r.day, daysInMonth(date));
}

export function nextDueAfter(r: Pick<Recurring, "every" | "day">, date: string): string {
	let d = addDays(date, 1);
	while (!isDueOn(r, d)) d = addDays(d, 1);
	return d;
}
