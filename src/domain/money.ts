import type { Currency } from "../models";

export function toUsdCents(amount: number, currency: Currency, rielPerDollar: number): number {
	if (currency === "USD") return amount;

	if (!Number.isInteger(rielPerDollar) || rielPerDollar <= 0) {
		throw new Error(`Invalid exchange rate: ${rielPerDollar}. It must be a positive whole number of riel per $1.`);
	}
	return Math.floor((amount * 200 + rielPerDollar) / (rielPerDollar * 2));
}

export type DailyLevel = "green" | "yellow" | "red";

export const LEVEL_EMOJI: Record<DailyLevel, string> = { green: "🟢", yellow: "🟡", red: "🔴" };

export function dailyLevel(spentCents: number, limitCents: number): DailyLevel {
	if (spentCents * 100 < limitCents * 75) return "green";
	if (spentCents <= limitCents) return "yellow";
	return "red";
}

export interface MonthInput {
	budgetCents: number;
	savingsGoalCents: number;
	spentCents: number;
}

export interface MonthNumbers {
	spendableCents: number;
	leftToSpendCents: number;
	savedCents: number;
	overByCents: number;
	goalMet: boolean;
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

export interface DayRecord {
	logged: boolean;
	dailySpentCents: number;
}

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
