// SQL for the `settings` table (a single row with id = 1).
import type { EditableSetting, Settings } from "../../models";

// Each editable setting mapped to its column. Column names in SQL come only
// from this fixed list, never from user input.
const COLUMNS: Record<EditableSetting, string> = {
	salaryCents: "salary_cents",
	savingsGoalCents: "savings_goal_cents",
	dailyLimitCents: "daily_limit_cents",
	rielPerDollar: "riel_per_dollar",
};

export class SettingsRepository {
	constructor(private readonly db: D1Database) {}

	get(): Promise<Settings | null> {
		return this.db
			.prepare(
				`SELECT salary_cents AS salaryCents, payday, savings_goal_cents AS savingsGoalCents,
				        daily_limit_cents AS dailyLimitCents, riel_per_dollar AS rielPerDollar
				 FROM settings WHERE id = 1`,
			)
			.first<Settings>();
	}

	// Insert the row, or replace it if it exists. Returned as a statement (not
	// run) so it can join a transaction with other statements.
	saveStatement(s: Settings, now: string): D1PreparedStatement {
		return this.db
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

	async update(field: EditableSetting, value: number): Promise<void> {
		await this.db.prepare(`UPDATE settings SET ${COLUMNS[field]} = ? WHERE id = 1`).bind(value).run();
	}
}
