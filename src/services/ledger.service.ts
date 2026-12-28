import type { Database } from "../db/database";
import { addDays, daysBetween, periodFor } from "../domain/dates";
import { dailyLevel, monthNumbers, streakDays, type DailyLevel, type DayRecord, type MonthNumbers } from "../domain/money";
import type { Month, Settings } from "../models";

export interface Snapshot {
	date: string;
	dailySpentCents: number;
	bigSpentCents: number;
	dailyLimitCents: number;
	level: DailyLevel;
	month: Month;
	monthSpentCents: number;
	monthBigCents: number;
	numbers: MonthNumbers;
	daysLeft: number;
}

export class LedgerService {
	constructor(private readonly db: Database) {}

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
