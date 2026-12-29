import type { Database } from "../db/database";
import type { Settings } from "../models";
import type { LedgerService } from "./ledger.service";

export type ClearScope = "today" | "month" | "all";

export interface ClearRange {
	scope: ClearScope;
	start: string;
	end: string;
	count: number;
}

export class HistoryService {
	constructor(
		private readonly db: Database,
		private readonly ledger: LedgerService,
	) {}

	async preview(scope: ClearScope, settings: Settings, today: string): Promise<ClearRange> {
		let start = "0000-01-01";
		let end = "9999-12-31";
		if (scope === "today") {
			start = end = today;
		} else if (scope === "month") {
			const month = await this.ledger.ensureMonth(settings, today);
			start = month.periodStart;
			end = month.periodEnd;
		}
		return { scope, start, end, count: await this.db.expenses.countBetween(start, end) };
	}

	async deleteBetween(start: string, end: string): Promise<number> {
		const [expenses] = await this.db.transaction([
			this.db.expenses.deleteBetweenStatement(start, end),
			this.db.noSpend.deleteBetweenStatement(start, end),
		]);
		return expenses?.meta.changes ?? 0;
	}

	deleteEverything(): Promise<void> {
		return this.db.deleteAllUserData();
	}
}
