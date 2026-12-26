// Every SQL query lives here, and nothing else does. The rest of the code calls
// these functions and never writes SQL. The tables are defined in
// migrations/0001_init.sql.
//
// D1 basics used below:
//   db.prepare(sql).bind(a, b)  -> a statement with ? placeholders filled in
//                                  (placeholders, never string concatenation,
//                                  so text you type can't break the SQL)
//   .first<T>()                 -> the first row, or null
//   .all<T>()                   -> { results: T[] }
//   .run()                      -> { meta: { changes } } for INSERT/UPDATE/DELETE
//   db.batch([...])             -> several statements in ONE transaction:
//                                  all succeed, or none are applied

import type { Currency } from "./parse";

export interface Settings {
	salaryCents: number;
	payday: number;
	savingsGoalCents: number;
	dailyLimitCents: number;
	rielPerDollar: number;
}

export interface Month {
	periodStart: string;
	periodEnd: string;
	budgetCents: number;
	savingsGoalCents: number;
	isFirst: boolean;
}

export interface NewExpense {
	localDate: string;
	createdAt: string;
	description: string;
	originalAmount: number;
	currency: Currency;
	rielPerDollar: number;
	usdCents: number;
	isBig: boolean;
}

export interface Expense extends NewExpense {
	id: number;
	batchId: string;
}

export interface Conversation {
	step: string;
	data: Record<string, unknown>;
}

// ---------------------------------------------------------------- settings

export async function getSettings(db: D1Database): Promise<Settings | null> {
	return db
		.prepare(
			`SELECT salary_cents AS salaryCents, payday, savings_goal_cents AS savingsGoalCents,
			        daily_limit_cents AS dailyLimitCents, riel_per_dollar AS rielPerDollar
			 FROM settings WHERE id = 1`,
		)
		.first<Settings>();
}

// Insert the settings row, or replace it if it already exists.
export function saveSettingsStatement(db: D1Database, s: Settings, now: string): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO settings (id, salary_cents, payday, savings_goal_cents, daily_limit_cents, riel_per_dollar, created_at)
			 VALUES (1, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT (id) DO UPDATE SET
			   salary_cents = excluded.salary_cents, payday = excluded.payday,
			   savings_goal_cents = excluded.savings_goal_cents,
			   daily_limit_cents = excluded.daily_limit_cents, riel_per_dollar = excluded.riel_per_dollar`,
		)
		.bind(s.salaryCents, s.payday, s.savingsGoalCents, s.dailyLimitCents, s.rielPerDollar, now);
}

// The only settings a command may change, mapped to their column.
const SETTING_COLUMNS = {
	salaryCents: "salary_cents",
	savingsGoalCents: "savings_goal_cents",
	dailyLimitCents: "daily_limit_cents",
	rielPerDollar: "riel_per_dollar",
} as const;

export async function updateSetting(
	db: D1Database,
	field: keyof typeof SETTING_COLUMNS,
	value: number,
): Promise<void> {
	// The column name comes from our fixed list above, never from user input.
	await db.prepare(`UPDATE settings SET ${SETTING_COLUMNS[field]} = ? WHERE id = 1`).bind(value).run();
}

// ------------------------------------------------------------------ months

const MONTH_COLUMNS = `period_start AS periodStart, period_end AS periodEnd, budget_cents AS budgetCents,
	savings_goal_cents AS savingsGoalCents, is_first AS isFirst`;

function toMonth(row: (Omit<Month, "isFirst"> & { isFirst: number }) | null): Month | null {
	return row ? { ...row, isFirst: row.isFirst === 1 } : null;
}

export async function getMonth(db: D1Database, periodStart: string): Promise<Month | null> {
	const row = await db
		.prepare(`SELECT ${MONTH_COLUMNS} FROM months WHERE period_start = ?`)
		.bind(periodStart)
		.first<Omit<Month, "isFirst"> & { isFirst: number }>();
	return toMonth(row);
}

export async function getAllMonths(db: D1Database): Promise<Month[]> {
	const { results } = await db
		.prepare(`SELECT ${MONTH_COLUMNS} FROM months ORDER BY period_start`)
		.all<Omit<Month, "isFirst"> & { isFirst: number }>();
	return results.map((r) => toMonth(r) as Month);
}

// Insert a month, or update its budget and goal if it already exists.
export function saveMonthStatement(db: D1Database, m: Month): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO months (period_start, period_end, budget_cents, savings_goal_cents, is_first)
			 VALUES (?, ?, ?, ?, ?)
			 ON CONFLICT (period_start) DO UPDATE SET
			   budget_cents = excluded.budget_cents, savings_goal_cents = excluded.savings_goal_cents`,
		)
		.bind(m.periodStart, m.periodEnd, m.budgetCents, m.savingsGoalCents, m.isFirst ? 1 : 0);
}

export async function saveMonth(db: D1Database, m: Month): Promise<void> {
	await saveMonthStatement(db, m).run();
}

// ---------------------------------------------------------------- expenses

// Saves all expenses of one message under one batch id, in one transaction.
export async function insertExpenses(db: D1Database, expenses: NewExpense[], batchId: string): Promise<void> {
	const statements = expenses.map((e) =>
		db
			.prepare(
				`INSERT INTO expenses (local_date, created_at, description, original_amount, currency,
				                       riel_per_dollar, usd_cents, is_big, batch_id)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			)
			.bind(
				e.localDate,
				e.createdAt,
				e.description,
				e.originalAmount,
				e.currency,
				e.rielPerDollar,
				e.usdCents,
				e.isBig ? 1 : 0,
				batchId,
			),
	);
	await db.batch(statements);
}

// Undo: deletes every expense of one message. Returns how many were deleted
// (0 means it was already undone).
export async function deleteBatch(db: D1Database, batchId: string): Promise<number> {
	const result = await db.prepare(`DELETE FROM expenses WHERE batch_id = ?`).bind(batchId).run();
	return result.meta.changes;
}

const EXPENSE_COLUMNS = `id, local_date AS localDate, created_at AS createdAt, description,
	original_amount AS originalAmount, currency, riel_per_dollar AS rielPerDollar,
	usd_cents AS usdCents, is_big AS isBig, batch_id AS batchId`;

export async function getExpensesOn(db: D1Database, date: string): Promise<Expense[]> {
	const { results } = await db
		.prepare(`SELECT ${EXPENSE_COLUMNS} FROM expenses WHERE local_date = ? ORDER BY id`)
		.bind(date)
		.all<Omit<Expense, "isBig"> & { isBig: number }>();
	return results.map((r) => ({ ...r, isBig: r.isBig === 1 }));
}

export interface Totals {
	dailyCents: number; // normal expenses (count toward the daily limit)
	bigCents: number; // "big" expenses (month only)
}

// Totals for a date range (inclusive). Text dates compare correctly in SQL too.
export async function totalsBetween(db: D1Database, start: string, end: string): Promise<Totals> {
	const row = await db
		.prepare(
			`SELECT COALESCE(SUM(CASE WHEN is_big = 0 THEN usd_cents END), 0) AS dailyCents,
			        COALESCE(SUM(CASE WHEN is_big = 1 THEN usd_cents END), 0) AS bigCents
			 FROM expenses WHERE local_date BETWEEN ? AND ?`,
		)
		.bind(start, end)
		.first<Totals>();
	return row ?? { dailyCents: 0, bigCents: 0 };
}

// Per-day normal totals in a range, for the streak: date -> cents.
export async function dailyTotalsBetween(db: D1Database, start: string, end: string): Promise<Map<string, number>> {
	const { results } = await db
		.prepare(
			`SELECT local_date AS date, SUM(CASE WHEN is_big = 0 THEN usd_cents ELSE 0 END) AS cents
			 FROM expenses WHERE local_date BETWEEN ? AND ? GROUP BY local_date`,
		)
		.bind(start, end)
		.all<{ date: string; cents: number }>();
	return new Map(results.map((r) => [r.date, r.cents]));
}

// ------------------------------------------------------- "spent nothing" days

export async function markNoSpend(db: D1Database, date: string, now: string): Promise<void> {
	await db
		.prepare(`INSERT INTO no_spend_days (local_date, created_at) VALUES (?, ?) ON CONFLICT DO NOTHING`)
		.bind(date, now)
		.run();
}

export async function noSpendDatesBetween(db: D1Database, start: string, end: string): Promise<Set<string>> {
	const { results } = await db
		.prepare(`SELECT local_date AS date FROM no_spend_days WHERE local_date BETWEEN ? AND ?`)
		.bind(start, end)
		.all<{ date: string }>();
	return new Set(results.map((r) => r.date));
}

// Logged = at least one expense OR "Spent nothing" tapped that day.
export async function hasLoggedOn(db: D1Database, date: string): Promise<boolean> {
	const row = await db
		.prepare(
			`SELECT EXISTS (SELECT 1 FROM expenses WHERE local_date = ?1)
			     OR EXISTS (SELECT 1 FROM no_spend_days WHERE local_date = ?1) AS logged`,
		)
		.bind(date)
		.first<{ logged: number }>();
	return row?.logged === 1;
}

// ------------------------------------------------------------ conversation

export async function getConversation(db: D1Database): Promise<Conversation | null> {
	const row = await db
		.prepare(`SELECT step, data FROM conversation WHERE id = 1`)
		.first<{ step: string; data: string }>();
	return row ? { step: row.step, data: JSON.parse(row.data) as Record<string, unknown> } : null;
}

export async function setConversation(db: D1Database, c: Conversation, now: string): Promise<void> {
	await db
		.prepare(
			`INSERT INTO conversation (id, step, data, updated_at) VALUES (1, ?, ?, ?)
			 ON CONFLICT (id) DO UPDATE SET step = excluded.step, data = excluded.data, updated_at = excluded.updated_at`,
		)
		.bind(c.step, JSON.stringify(c.data), now)
		.run();
}

export async function clearConversation(db: D1Database): Promise<void> {
	await db.prepare(`DELETE FROM conversation WHERE id = 1`).run();
}

// ------------------------------------------------------------ clearing history

// How many expenses are in a date range (inclusive). For the "are you sure?".
export async function countExpensesBetween(db: D1Database, start: string, end: string): Promise<number> {
	const row = await db
		.prepare(`SELECT COUNT(*) AS n FROM expenses WHERE local_date BETWEEN ? AND ?`)
		.bind(start, end)
		.first<{ n: number }>();
	return row?.n ?? 0;
}

// Deletes expenses AND "Spent nothing" marks in a date range, in one transaction.
export async function deleteHistoryBetween(db: D1Database, start: string, end: string): Promise<number> {
	const [expenses] = await db.batch([
		db.prepare(`DELETE FROM expenses WHERE local_date BETWEEN ? AND ?`).bind(start, end),
		db.prepare(`DELETE FROM no_spend_days WHERE local_date BETWEEN ? AND ?`).bind(start, end),
	]);
	return expenses?.meta.changes ?? 0;
}

// Start over: empties every table (settings too), in one transaction.
export async function deleteEverything(db: D1Database): Promise<void> {
	await db.batch(
		["expenses", "no_spend_days", "months", "settings", "conversation"].map((t) => db.prepare(`DELETE FROM ${t}`)),
	);
}

// Every expense in a date range (inclusive), oldest first. For the monthly bill.
export async function getExpensesBetween(db: D1Database, start: string, end: string): Promise<Expense[]> {
	const { results } = await db
		.prepare(`SELECT ${EXPENSE_COLUMNS} FROM expenses WHERE local_date BETWEEN ? AND ? ORDER BY local_date, id`)
		.bind(start, end)
		.all<Omit<Expense, "isBig"> & { isBig: number }>();
	return results.map((r) => ({ ...r, isBig: r.isBig === 1 }));
}
