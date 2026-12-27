// The ledger: combines saved data (db) with the money rules (domain/money.ts)
// and date rules (domain/dates.ts). Every total, status and streak the bot
// shows comes from here; controllers and jobs never compute them themselves.

import type { Database } from "../db/database";
import { addDays, daysBetween, periodFor } from "../domain/dates";
import { dailyLevel, monthNumbers, streakDays, type DailyLevel, type DayRecord, type MonthNumbers } from "../domain/money";
import type { Month, Settings } from "../models";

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

export class LedgerService {
	constructor(private readonly db: Database) {}

	// The month containing `date`. If it doesn't exist yet (a new month
	// started), create it from the current settings, which hold last month's
	// salary and goal unless you changed them. That is how "if I don't answer
	// the payday question, use last month's" works.
	async ensureMonth(settings: Settings, date: string): Promise<Month> {
		const period = periodFor(date, settings.payday);
		const existing = await this.db.months.get(period.start);
		if (existing) return existing;
		const month: Month = {
			periodStart: period.start,
			periodEnd: period.end,
			budgetCents: settings.salaryCents,
			savingsGoalCents: settings.savingsGoalCents,
			isFirst: false,
		};
		await this.db.months.save(month);
		return month;
	}

	// The month before the one containing `date` (null if there is none).
	async previousMonth(settings: Settings, date: string): Promise<Month | null> {
		const current = periodFor(date, settings.payday);
		return this.db.months.get(periodFor(addDays(current.start, -1), settings.payday).start);
	}

	async snapshot(settings: Settings, date: string): Promise<Snapshot> {
		const month = await this.ensureMonth(settings, date);
		const [today, monthTotals] = await Promise.all([
			this.db.expenses.totalsBetween(date, date),
			this.db.expenses.totalsBetween(month.periodStart, month.periodEnd),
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
			numbers: monthNumbers({ budgetCents: month.budgetCents, savingsGoalCents: month.savingsGoalCents, spentCents: monthSpentCents }),
			daysLeft: daysBetween(date, month.periodEnd),
		};
	}

	// Days in a row (ending today) you logged and stayed within the daily
	// limit. We look back at most 400 days, which is plenty for a streak.
	async streak(settings: Settings, today: string): Promise<number> {
		const from = addDays(today, -400);
		const [dailyTotals, noSpend] = await Promise.all([
			this.db.expenses.dailyTotalsBetween(from, today),
			this.db.noSpend.datesBetween(from, today),
		]);
		const days = new Map<string, DayRecord>();
		for (const [date, cents] of dailyTotals) days.set(date, { logged: true, dailySpentCents: cents });
		for (const date of noSpend) if (!days.has(date)) days.set(date, { logged: true, dailySpentCents: 0 });
		return streakDays(today, settings.dailyLimitCents, days, (d) => addDays(d, -1));
	}

	// Money saved over every month so far: Σ (budget − spent) per month.
	// The current month counts what is left right now.
	async totalSaved(): Promise<number> {
		const months = await this.db.months.all();
		let total = 0;
		for (const m of months) {
			const t = await this.db.expenses.totalsBetween(m.periodStart, m.periodEnd);
			total += m.budgetCents - (t.dailyCents + t.bigCents);
		}
		return total;
	}
}
