import type { Database } from "../db/database";
import { isDueOn } from "../domain/recurring";
import type { NewRecurring, Recurring, Settings } from "../models";
import type { ExpenseService, LogResult } from "./expense.service";

export const MAX_RECURRING = 20;

export class RecurringService {
	constructor(
		private readonly db: Database,
		private readonly expenses: ExpenseService,
	) {}

	list(): Promise<Recurring[]> {
		return this.db.recurring.list();
	}

	async add(r: NewRecurring): Promise<Recurring | null> {
		if ((await this.db.recurring.list()).length >= MAX_RECURRING) return null;
		return this.db.recurring.add(r, new Date().toISOString());
	}

	remove(id: number): Promise<boolean> {
		return this.db.recurring.remove(id);
	}

	async logDue(settings: Settings, date: string): Promise<(LogResult & { ok: true }) | null> {
		const due = (await this.db.recurring.list()).filter((r) => isDueOn(r, date));
		if (due.length === 0) return null;
		return this.expenses.save(
			due.map((r) => ({ description: r.description, amount: r.amount, currency: r.currency, isBig: true, category: r.category })),
			settings,
			date,
			new Date(),
		);
	}
}
