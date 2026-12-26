// Money rules. Every amount here is a whole number of US cents.
// Pure functions: numbers in, numbers out.

import type { Currency } from "./parse";

// The starting rate from the brief: 4,000 riel = $1. `/rate` can change it later.
export const DEFAULT_RIEL_PER_DOLLAR = 4000;

// Converts an expense to US cents so riel and dollars can be added together.
//   USD: the amount is already in cents.
//   KHR: cents = riel × 100 ÷ rate, rounded to the NEAREST cent (half rounds up).
//
// Rounding with integers only: dividing gives a fraction, and "nearest" means
// adding half the divisor before dividing down. To keep everything whole we
// double both sides:  floor((riel × 200 + rate) / (rate × 2))
//   1500៛ at 4000: floor((300000 + 4000) / 8000) = floor(38.0)   = 38
//   1499៛ at 4000: floor((299800 + 4000) / 8000) = floor(37.975) = 37
export function toUsdCents(amount: number, currency: Currency, rielPerDollar: number): number {
	if (currency === "USD") return amount;

	if (!Number.isInteger(rielPerDollar) || rielPerDollar <= 0) {
		throw new Error(`Invalid exchange rate: ${rielPerDollar}. It must be a positive whole number of riel per $1.`);
	}
	return Math.floor((amount * 200 + rielPerDollar) / (rielPerDollar * 2));
}

// ---------------------------------------------------------------------------
// Daily limit status: 🟢 under 75%, 🟡 75% to 100%, 🔴 over the limit.
// Only normal (not "big") expenses count toward the daily limit.
// ---------------------------------------------------------------------------

export type DailyLevel = "green" | "yellow" | "red";

export const LEVEL_EMOJI: Record<DailyLevel, string> = { green: "🟢", yellow: "🟡", red: "🔴" };

// Compare with whole numbers: spent/limit < 75%  <=>  spent × 100 < limit × 75.
export function dailyLevel(spentCents: number, limitCents: number): DailyLevel {
	if (spentCents * 100 < limitCents * 75) return "green";
	if (spentCents <= limitCents) return "yellow";
	return "red";
}

// ---------------------------------------------------------------------------
// Month numbers.
//   money to spend = budget − savings goal
//   money saved    = budget − everything spent (normal + big)
// "budget" is the salary, or, in the very first month, the money you had left
// until payday. Going over never blocks you: it just lowers what you save.
// ---------------------------------------------------------------------------

export interface MonthInput {
	budgetCents: number;
	savingsGoalCents: number;
	spentCents: number; // everything spent this month, big included
}

export interface MonthNumbers {
	spendableCents: number; // budget − goal
	leftToSpendCents: number; // spendable − spent (negative = over)
	savedCents: number; // budget − spent (what you'd save if you stopped now)
	overByCents: number; // how far past "money to spend" you are (0 if not)
	goalMet: boolean; // saved ≥ goal
}

export function monthNumbers({ budgetCents, savingsGoalCents, spentCents }: MonthInput): MonthNumbers {
	const spendableCents = budgetCents - savingsGoalCents;
	const leftToSpendCents = spendableCents - spentCents;
	const savedCents = budgetCents - spentCents;
	return {
		spendableCents,
		leftToSpendCents,
		savedCents,
		overByCents: Math.max(0, -leftToSpendCents),
		goalMet: savedCents >= savingsGoalCents,
	};
}

// ---------------------------------------------------------------------------
// Streak: how many days in a row, ending today, you LOGGED (an expense or
// "Spent nothing") AND stayed within the daily limit.
// ---------------------------------------------------------------------------

export interface DayRecord {
	logged: boolean;
	dailySpentCents: number; // normal expenses only
}

// `days` maps "YYYY-MM-DD" -> record; missing days count as not logged.
// `previousDay` gives the date before a date (dates.addDays(d, -1)).
export function streakDays(
	today: string,
	limitCents: number,
	days: Map<string, DayRecord>,
	previousDay: (date: string) => string,
	maxDays = 400,
): number {
	let count = 0;
	let date = today;
	while (count < maxDays) {
		const day = days.get(date);
		if (!day || !day.logged || day.dailySpentCents > limitCents) break;
		count++;
		date = previousDay(date);
	}
	return count;
}
