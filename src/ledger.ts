// The "ledger": business logic that combines the database (db.ts) with the
// money rules (money.ts) and date rules (dates.ts). The bot and the scheduled
// jobs call these functions; they never compute totals themselves.

import { addDays, daysBetween, periodFor } from "./dates";
import * as db from "./db";
import type { Month, NewExpense, Settings } from "./db";
import { dailyLevel, monthNumbers, streakDays, toUsdCents, type DailyLevel, type DayRecord, type MonthNumbers } from "./money";
import type { ParsedExpense } from "./parse";
import { buildReport, renderBill, type Report } from "./report";

// The month row for the period containing `date`. If it doesn't exist yet
// (a new month started), create it from the current settings, which hold last
// month's salary and savings goal unless you changed them. That is how "if I
// don't answer the payday question, use last month's" works.
export async function ensureMonth(database: D1Database, settings: Settings, date: string): Promise<Month> {
	const period = periodFor(date, settings.payday);
	const existing = await db.getMonth(database, period.start);
	if (existing) return existing;

	const month: Month = {
		periodStart: period.start,
		periodEnd: period.end,
		budgetCents: settings.salaryCents,
		savingsGoalCents: settings.savingsGoalCents,
		isFirst: false,
	};
	await db.saveMonth(database, month);
	return month;
}

// Turns parsed lines into database rows: adds the date, the rate used and the
// converted US cents, keeping the original amount and currency too.
export function toNewExpenses(parsed: ParsedExpense[], settings: Settings, localDate: string, createdAt: string): NewExpense[] {
	return parsed.map((p) => ({
		localDate,
		createdAt,
		description: p.description,
		originalAmount: p.amount,
		currency: p.currency,
		rielPerDollar: settings.rielPerDollar,
		usdCents: toUsdCents(p.amount, p.currency, settings.rielPerDollar),
		isBig: p.isBig,
	}));
}

// Everything a reply needs to know about "today" and "this month".
export interface Snapshot {
	date: string;
	dailySpentCents: number; // today, normal expenses
	bigSpentCents: number; // today, big expenses
	dailyLimitCents: number;
	level: DailyLevel;
	month: Month;
	monthSpentCents: number; // this month, everything
	monthBigCents: number; // this month, big only
	numbers: MonthNumbers;
	daysLeft: number; // in this month, today included
}

export async function getSnapshot(database: D1Database, settings: Settings, date: string): Promise<Snapshot> {
	const month = await ensureMonth(database, settings, date);
	const [today, monthTotals] = await Promise.all([
		db.totalsBetween(database, date, date),
		db.totalsBetween(database, month.periodStart, month.periodEnd),
	]);
	const monthSpentCents = monthTotals.dailyCents + monthTotals.bigCents;
	return {
		date,
		dailySpentCents: today.dailyCents,
		bigSpentCents: today.bigCents,
		dailyLimitCents: settings.dailyLimitCents,
		level: dailyLevel(today.dailyCents, settings.dailyLimitCents),
		month,
		monthSpentCents,
		monthBigCents: monthTotals.bigCents,
		numbers: monthNumbers({
			budgetCents: month.budgetCents,
			savingsGoalCents: month.savingsGoalCents,
			spentCents: monthSpentCents,
		}),
		daysLeft: daysBetween(date, month.periodEnd),
	};
}

// Days in a row (ending today) you logged and stayed within the daily limit.
// We look back at most 400 days, which is plenty for a streak.
export async function getStreak(database: D1Database, settings: Settings, today: string): Promise<number> {
	const from = addDays(today, -400);
	const [dailyTotals, noSpend] = await Promise.all([
		db.dailyTotalsBetween(database, from, today),
		db.noSpendDatesBetween(database, from, today),
	]);
	const days = new Map<string, DayRecord>();
	for (const [date, cents] of dailyTotals) days.set(date, { logged: true, dailySpentCents: cents });
	for (const date of noSpend) if (!days.has(date)) days.set(date, { logged: true, dailySpentCents: 0 });
	return streakDays(today, settings.dailyLimitCents, days, (d) => addDays(d, -1));
}

// Money saved over every month so far: Σ (budget − spent) per month.
// The current month counts what is left right now.
export async function getTotalSaved(database: D1Database): Promise<number> {
	const months = await db.getAllMonths(database);
	let total = 0;
	for (const m of months) {
		const t = await db.totalsBetween(database, m.periodStart, m.periodEnd);
		total += m.budgetCents - (t.dailyCents + t.bigCents);
	}
	return total;
}

// The monthly bill as PDF bytes, plus a file name, for a given month.
export async function buildBill(
	database: D1Database,
	settings: Settings,
	month: Month,
	today: string,
): Promise<{ bytes: Uint8Array; fileName: string; report: Report }> {
	const expenses = await db.getExpensesBetween(database, month.periodStart, month.periodEnd);
	const report = buildReport(month, expenses, settings.dailyLimitCents, today);
	return { bytes: renderBill(report), fileName: `money-report-${month.periodStart}.pdf`, report };
}

// The month before the one containing `date` (null if there is none).
export async function getPreviousMonth(database: D1Database, settings: Settings, date: string): Promise<Month | null> {
	const current = periodFor(date, settings.payday);
	return db.getMonth(database, periodFor(addDays(current.start, -1), settings.payday).start);
}
