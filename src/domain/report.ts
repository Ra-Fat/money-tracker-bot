// The monthly report's numbers (pure): per-day totals, top items, days within
// the limit... The PDF drawing lives in views/bill.view.ts.

import { addDays, daysBetween } from "./dates";
import type { Expense, Month } from "../models";
import { monthNumbers, type MonthNumbers } from "./money";

export interface DayTotal {
	date: string;
	dailyCents: number;
	bigCents: number;
}

export interface TopItem {
	description: string;
	count: number;
	totalCents: number;
}

export interface Report {
	month: Month;
	numbers: MonthNumbers;
	isComplete: boolean; // the whole month is over (or it's its last day)
	generatedOn: string;
	dailyLimitCents: number;
	spentCents: number;
	dailyCents: number;
	bigCents: number;
	days: DayTotal[]; // every day from the start until today (or the end)
	daysWithinLimit: number;
	daysOverLimit: number;
	averagePerDayCents: number;
	highestDay: DayTotal | null;
	topItems: TopItem[];
	expenses: Expense[];
}

export function buildReport(month: Month, expenses: Expense[], dailyLimitCents: number, today: string): Report {
	const lastDay = today < month.periodEnd ? today : month.periodEnd;
	const dayCount = Math.max(1, daysBetween(month.periodStart, lastDay));

	// One entry per day, zero when nothing was spent.
	const byDate = new Map<string, DayTotal>();
	for (let i = 0; i < dayCount; i++) {
		const date = addDays(month.periodStart, i);
		byDate.set(date, { date, dailyCents: 0, bigCents: 0 });
	}
	for (const e of expenses) {
		const day = byDate.get(e.localDate);
		if (!day) continue;
		if (e.isBig) day.bigCents += e.usdCents;
		else day.dailyCents += e.usdCents;
	}
	const days = [...byDate.values()];
	const dailyCents = days.reduce((s, d) => s + d.dailyCents, 0);
	const bigCents = days.reduce((s, d) => s + d.bigCents, 0);
	const spentCents = dailyCents + bigCents;

	// Group by description ("Lunch" and "lunch" together), biggest first.
	const groups = new Map<string, TopItem>();
	for (const e of expenses) {
		const key = e.description.trim().toLowerCase();
		const g = groups.get(key) ?? { description: e.description.trim(), count: 0, totalCents: 0 };
		g.count++;
		g.totalCents += e.usdCents;
		groups.set(key, g);
	}

	const highestDay = days.reduce<DayTotal | null>(
		(best, d) => (d.dailyCents + d.bigCents > (best ? best.dailyCents + best.bigCents : 0) ? d : best),
		null,
	);

	return {
		month,
		numbers: monthNumbers({ budgetCents: month.budgetCents, savingsGoalCents: month.savingsGoalCents, spentCents }),
		isComplete: today >= month.periodEnd,
		generatedOn: today,
		dailyLimitCents,
		spentCents,
		dailyCents,
		bigCents,
		days,
		daysWithinLimit: days.filter((d) => d.dailyCents <= dailyLimitCents).length,
		daysOverLimit: days.filter((d) => d.dailyCents > dailyLimitCents).length,
		averagePerDayCents: Math.round(spentCents / dayCount),
		highestDay,
		topItems: [...groups.values()].sort((a, b) => b.totalCents - a.totalCents).slice(0, 8),
		expenses: [...expenses].sort((a, b) => (a.localDate === b.localDate ? a.id - b.id : a.localDate < b.localDate ? -1 : 1)),
	};
}
