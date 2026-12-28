// Setup and every settings change (/salary, /save, /limit, /rate, the payday
// answers, "Use these" from /suggest). The rules for what is allowed live
// here; controllers only read your input and show the result.

import { DEFAULT_RIEL_PER_DOLLAR, RATE_MAX, RATE_MIN } from "../config/constants";
import type { Database } from "../db/database";
import { usd } from "../lib/format-money";
import { daysBetween, periodFor } from "../domain/dates";
import type { Month, Settings } from "../models";
import type { LedgerService, Snapshot } from "./ledger.service";

// A change either fails with a message for you, or succeeds with today's status.
export type ChangeResult<Extra = object> = { ok: false; error: string } | ({ ok: true; snapshot: Snapshot } & Extra);

export interface SetupAnswers {
	salaryCents: number;
	payday: number;
	savingsGoalCents: number;
	dailyLimitCents: number;
	leftCents?: number; // only from the old "money left" question (setups started before it was removed)
}

export interface SetupResult {
	settings: Settings;
	firstMonth: Month;
	daysLeft: number;
}

export class SettingsService {
	constructor(
		private readonly db: Database,
		private readonly ledger: LedgerService,
	) {}

	get(): Promise<Settings | null> {
		return this.db.settings.get();
	}

	// Telegram refused a message because this person blocked the bot.
	markBlocked(): Promise<void> {
		return this.db.settings.markBlocked(new Date().toISOString());
	}

	markActive(): Promise<void> {
		return this.db.settings.markActive();
	}

	// Saves the setup answers. The first month is special: it starts mid-month,
	// so its budget is your daily limit for each day left until payday, and the
	// savings goal starts from your next payday.
	async completeSetup(answers: SetupAnswers, today: string): Promise<SetupResult> {
		const settings: Settings = {
			salaryCents: answers.salaryCents,
			payday: answers.payday,
			savingsGoalCents: answers.savingsGoalCents,
			dailyLimitCents: answers.dailyLimitCents,
			rielPerDollar: DEFAULT_RIEL_PER_DOLLAR,
		};
		const period = periodFor(today, settings.payday);
		const daysLeft = daysBetween(today, period.end);
		const firstMonth: Month = {
			periodStart: period.start,
			periodEnd: period.end,
			budgetCents: answers.leftCents ?? settings.dailyLimitCents * daysLeft,
			savingsGoalCents: 0,
			isFirst: true,
		};
		// Both rows in one transaction: setup is saved completely or not at all.
		await this.db.transaction([
			this.db.settings.saveStatement(settings, new Date().toISOString()),
			this.db.months.saveStatement(firstMonth),
		]);
		return { settings, firstMonth, daysLeft };
	}

	// The 8 AM payday answers. They update the month the question was about
	// (saved when it was asked), even if you answer a day later.
	async applyPaydayAnswers(salaryCents: number, savingsGoalCents: number, periodStart: string, today: string): Promise<boolean> {
		const settings = await this.db.settings.get();
		if (!settings) return false;
		await this.db.settings.update("salaryCents", salaryCents);
		await this.db.settings.update("savingsGoalCents", savingsGoalCents);
		const month = (await this.db.months.get(periodStart)) ?? (await this.ledger.ensureMonth(settings, today));
		await this.db.months.save({ ...month, budgetCents: salaryCents, savingsGoalCents });
		return true;
	}

	// This month's budget follows the salary, except the first month, whose
	// budget was worked out from your daily limit.
	async changeSalary(settings: Settings, cents: number, today: string): Promise<ChangeResult<{ appliesNextMonth: boolean }>> {
		const month = await this.ledger.ensureMonth(settings, today);
		if (!month.isFirst && month.savingsGoalCents > cents) {
			return { ok: false, error: `Your savings goal (${usd(month.savingsGoalCents)}) is more than that. Lower it first with /save.` };
		}
		await this.db.settings.update("salaryCents", cents);
		if (!month.isFirst) await this.db.months.save({ ...month, budgetCents: cents });
		const snapshot = await this.ledger.snapshot({ ...settings, salaryCents: cents }, today);
		return { ok: true, snapshot, appliesNextMonth: month.isFirst };
	}

	currentMonth(settings: Settings, today: string): Promise<Month> {
		return this.ledger.ensureMonth(settings, today);
	}

	async changeSavingsGoal(settings: Settings, cents: number, today: string): Promise<ChangeResult> {
		const month = await this.ledger.ensureMonth(settings, today);
		if (cents > month.budgetCents) {
			return { ok: false, error: `The goal can't be more than this month's budget (${usd(month.budgetCents)}).` };
		}
		await this.db.settings.update("savingsGoalCents", cents);
		await this.db.months.save({ ...month, savingsGoalCents: cents });
		return { ok: true, snapshot: await this.ledger.snapshot(settings, today) };
	}

	async changeDailyLimit(settings: Settings, cents: number, today: string): Promise<ChangeResult> {
		await this.db.settings.update("dailyLimitCents", cents);
		return { ok: true, snapshot: await this.ledger.snapshot({ ...settings, dailyLimitCents: cents }, today) };
	}

	// Only new expenses use the new rate; saved ones keep theirs.
	async changeRate(rate: number): Promise<{ ok: true } | { ok: false; error: string }> {
		if (!Number.isInteger(rate) || rate < RATE_MIN || rate > RATE_MAX) {
			return { ok: false, error: "Send the number of riel per $1, between 1,000 and 20,000. Example: /rate 4100" };
		}
		await this.db.settings.update("rielPerDollar", rate);
		return { ok: true };
	}

	// "Use these" from /suggest. The goal applies to this month too, unless it's
	// the first month or bigger than this month's budget.
	async applySuggestion(goalCents: number, limitCents: number, today: string): Promise<ChangeResult<{ goalStartsNextMonth: boolean }> | null> {
		const settings = await this.db.settings.get();
		if (!settings) return null;
		const month = await this.ledger.ensureMonth(settings, today);
		await this.db.settings.update("savingsGoalCents", goalCents);
		await this.db.settings.update("dailyLimitCents", limitCents);
		const goalStartsNextMonth = month.isFirst || goalCents > month.budgetCents;
		if (!goalStartsNextMonth) await this.db.months.save({ ...month, savingsGoalCents: goalCents });
		const snapshot = await this.ledger.snapshot({ ...settings, dailyLimitCents: limitCents }, today);
		return { ok: true, snapshot, goalStartsNextMonth };
	}
}
