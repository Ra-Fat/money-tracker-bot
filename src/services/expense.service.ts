import type { Database } from "../db/database";
import { guessCategory } from "../domain/categories";
import { toUsdCents } from "../domain/money";
import { parseMessage, type ParsedExpense } from "../domain/parse";
import type { Category, Currency, Expense, NewExpense, Settings } from "../models";
import type { Failure } from "../lib/message";
import type { LedgerService, Snapshot } from "./ledger.service";

export type LogResult =
	| { ok: false; errors: string[] }
	| { ok: true; rows: NewExpense[]; batchId: string; snapshot: Snapshot };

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
		category: p.category ?? guessCategory(p.description),
	}));
}

export class ExpenseService {
	constructor(
		private readonly db: Database,
		private readonly ledger: LedgerService,
	) {}

	async log(text: string, settings: Settings, today: string, sentAt: Date, translate?: (f: Failure) => string): Promise<LogResult> {
		const parsed = parseMessage(text, translate);
		if (!parsed.ok) return { ok: false, errors: parsed.errors };
		return this.save(parsed.expenses, settings, today, sentAt);
	}

	async save(parsed: ParsedExpense[], settings: Settings, today: string, sentAt: Date): Promise<LogResult & { ok: true }> {
		const rows = toNewExpenses(parsed, settings, today, sentAt.toISOString());
		const batchId = crypto.randomUUID();
		await this.db.expenses.insertBatch(rows, batchId);
		return { ok: true, rows, batchId, snapshot: await this.ledger.snapshot(settings, today) };
	}

	frequentAmounts(category: Category, limit = 4): Promise<{ amount: number; currency: Currency }[]> {
		return this.db.expenses.frequentAmounts(category, limit);
	}

	totalsByCategory(start: string, end: string): Promise<{ category: Category; cents: number }[]> {
		return this.db.expenses.totalsByCategoryBetween(start, end);
	}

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

	all(): Promise<Expense[]> {
		return this.db.expenses.listBetween("0000-01-01", "9999-12-31");
	}

	hasLoggedOn(date: string): Promise<boolean> {
		return this.db.noSpend.hasLoggedOn(date);
	}
}
