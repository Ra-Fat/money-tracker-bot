// SQL for the `expenses` table. Every query is limited to this repository's
// user. Dates are "YYYY-MM-DD" text, which also compares correctly in SQL, so
// BETWEEN works for date ranges (inclusive).
import type { Expense, NewExpense, Totals } from "../../models";

const COLUMNS = `id, local_date AS localDate, created_at AS createdAt, description,
	original_amount AS originalAmount, currency, riel_per_dollar AS rielPerDollar,
	usd_cents AS usdCents, is_big AS isBig, batch_id AS batchId`;

type ExpenseRow = Omit<Expense, "isBig"> & { isBig: number };
const toExpense = (row: ExpenseRow): Expense => ({ ...row, isBig: row.isBig === 1 });

export class ExpenseRepository {
	constructor(
		private readonly db: D1Database,
		private readonly userId: number,
	) {}

	// Saves every line of one message under one batch id, in one transaction:
	// all lines are saved, or none.
	async insertBatch(expenses: NewExpense[], batchId: string): Promise<void> {
		const insert = this.db.prepare(
			`INSERT INTO expenses (user_id, local_date, created_at, description, original_amount, currency,
			                       riel_per_dollar, usd_cents, is_big, batch_id)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		);
		await this.db.batch(
			expenses.map((e) =>
				insert.bind(this.userId, e.localDate, e.createdAt, e.description, e.originalAmount, e.currency, e.rielPerDollar, e.usdCents, e.isBig ? 1 : 0, batchId),
			),
		);
	}

	// Undo: deletes one message's batch. Returns how many rows went (0 = already
	// undone, or not this user's batch).
	async deleteBatch(batchId: string): Promise<number> {
		const result = await this.db.prepare(`DELETE FROM expenses WHERE user_id = ? AND batch_id = ?`).bind(this.userId, batchId).run();
		return result.meta.changes;
	}

	async listOn(date: string): Promise<Expense[]> {
		return this.listBetween(date, date);
	}

	// Oldest first.
	async listBetween(start: string, end: string): Promise<Expense[]> {
		const { results } = await this.db
			.prepare(`SELECT ${COLUMNS} FROM expenses WHERE user_id = ? AND local_date BETWEEN ? AND ? ORDER BY local_date, id`)
			.bind(this.userId, start, end)
			.all<ExpenseRow>();
		return results.map(toExpense);
	}

	async totalsBetween(start: string, end: string): Promise<Totals> {
		const row = await this.db
			.prepare(
				`SELECT COALESCE(SUM(CASE WHEN is_big = 0 THEN usd_cents END), 0) AS dailyCents,
				        COALESCE(SUM(CASE WHEN is_big = 1 THEN usd_cents END), 0) AS bigCents
				 FROM expenses WHERE user_id = ? AND local_date BETWEEN ? AND ?`,
			)
			.bind(this.userId, start, end)
			.first<Totals>();
		return row ?? { dailyCents: 0, bigCents: 0 };
	}

	// Per-day normal totals, for the streak: date -> cents.
	async dailyTotalsBetween(start: string, end: string): Promise<Map<string, number>> {
		const { results } = await this.db
			.prepare(
				`SELECT local_date AS date, SUM(CASE WHEN is_big = 0 THEN usd_cents ELSE 0 END) AS cents
				 FROM expenses WHERE user_id = ? AND local_date BETWEEN ? AND ? GROUP BY local_date`,
			)
			.bind(this.userId, start, end)
			.all<{ date: string; cents: number }>();
		return new Map(results.map((r) => [r.date, r.cents]));
	}

	async countBetween(start: string, end: string): Promise<number> {
		const row = await this.db
			.prepare(`SELECT COUNT(*) AS n FROM expenses WHERE user_id = ? AND local_date BETWEEN ? AND ?`)
			.bind(this.userId, start, end)
			.first<{ n: number }>();
		return row?.n ?? 0;
	}

	deleteBetweenStatement(start: string, end: string): D1PreparedStatement {
		return this.db.prepare(`DELETE FROM expenses WHERE user_id = ? AND local_date BETWEEN ? AND ?`).bind(this.userId, start, end);
	}
}
