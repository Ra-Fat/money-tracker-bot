// /clear: work out exactly what a choice would delete, then delete it.

import type { Database } from "../db/database";
import type { Settings } from "../models";
import type { LedgerService } from "./ledger.service";

export type ClearScope = "today" | "month" | "all";

export interface ClearRange {
	start: string;
	end: string;
	what: string; // how the range is described to you
	count: number; // expenses in it
}

export class HistoryService {
	constructor(
		private readonly db: Database,
		private readonly ledger: LedgerService,
	) {}

	// The exact dates go into the confirm button, so tapping it tomorrow can't
	// delete a different "today".
	async preview(scope: ClearScope, settings: Settings, today: string): Promise<ClearRange> {
		let start = "0000-01-01";
		let end = "9999-12-31";
		let what = "ALL your expenses";
		if (scope === "today") {
			start = end = today;
			what = `today's expenses (${today})`;
		} else if (scope === "month") {
			const month = await this.ledger.ensureMonth(settings, today);
			start = month.periodStart;
			end = month.periodEnd;
			what = `this month's expenses (${start} to ${end})`;
		}
		return { start, end, what, count: await this.db.expenses.countBetween(start, end) };
	}

	// Deletes expenses AND "Spent nothing" marks in the range, in one transaction.
	async deleteBetween(start: string, end: string): Promise<number> {
		const [expenses] = await this.db.transaction([
			this.db.expenses.deleteBetweenStatement(start, end),
			this.db.noSpend.deleteBetweenStatement(start, end),
		]);
		return expenses?.meta.changes ?? 0;
	}

	// Start over: every table, settings included.
	deleteEverything(): Promise<void> {
		return this.db.deleteAllUserData();
	}
}
