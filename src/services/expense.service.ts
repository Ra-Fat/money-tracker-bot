// Logging expenses: read the message, convert, save as one batch, and Undo.

import type { Database } from "../db/database";
import { toUsdCents } from "../domain/money";
import { parseMessage, type ParsedExpense } from "../domain/parse";
import type { Expense, NewExpense, Settings } from "../models";
import type { LedgerService, Snapshot } from "./ledger.service";

export type LogResult =
	| { ok: false; errors: string[] }
	| { ok: true; rows: NewExpense[]; batchId: string; snapshot: Snapshot };

// Parsed lines -> database rows: adds the date, the rate used and the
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

export class ExpenseService {
	constructor(
		private readonly db: Database,
		private readonly ledger: LedgerService,
	) {}

	// 1. read the message (all or nothing), 2. turn it into rows, 3. save every
	// line under ONE batch id in one transaction, 4. return today's status.
	async log(text: string, settings: Settings, today: string, sentAt: Date): Promise<LogResult> {
		const parsed = parseMessage(text);
		if (!parsed.ok) return { ok: false, errors: parsed.errors };
		const rows = toNewExpenses(parsed.expenses, settings, today, sentAt.toISOString());
		const batchId = crypto.randomUUID();
		await this.db.expenses.insertBatch(rows, batchId);
		return { ok: true, rows, batchId, snapshot: await this.ledger.snapshot(settings, today) };
	}

	// Deletes one message's batch. snapshot is null if nothing was removed
	// (already undone) or you aren't set up.
	async undo(batchId: string, today: string): Promise<{ removed: number; snapshot: Snapshot | null }> {
		const removed = await this.db.expenses.deleteBatch(batchId);
		if (removed === 0) return { removed, snapshot: null };
		const settings = await this.db.settings.get();
		return { removed, snapshot: settings ? await this.ledger.snapshot(settings, today) : null };
	}

	async markNoSpend(date: string): Promise<void> {
		await this.db.noSpend.mark(date, new Date().toISOString());
	}

	async today(settings: Settings, today: string): Promise<{ expenses: Expense[]; snapshot: Snapshot }> {
		const [expenses, snapshot] = await Promise.all([this.db.expenses.listOn(today), this.ledger.snapshot(settings, today)]);
		return { expenses, snapshot };
	}

	// Every expense ever saved, oldest first (for /export).
	all(): Promise<Expense[]> {
		return this.db.expenses.listBetween("0000-01-01", "9999-12-31");
	}

	hasLoggedOn(date: string): Promise<boolean> {
		return this.db.noSpend.hasLoggedOn(date);
	}
}
