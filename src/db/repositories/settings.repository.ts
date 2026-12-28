// SQL for the `settings` table: one row per person who finished setup.
// Every query is limited to this repository's user.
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
	constructor(
		private readonly db: D1Database,
		private readonly userId: number,
	) {}

	get(): Promise<Settings | null> {
		return this.db
			.prepare(
				`SELECT salary_cents AS salaryCents, payday, savings_goal_cents AS savingsGoalCents,
				        daily_limit_cents AS dailyLimitCents, riel_per_dollar AS rielPerDollar
				 FROM settings WHERE user_id = ?`,
			)
			.bind(this.userId)
			.first<Settings>();
	}

	// Insert the row, or replace it if it exists. Returned as a statement (not
	// run) so it can join a transaction with other statements. Saving settings
	// also clears blocked_at: if you set up again, you clearly use the bot.
	saveStatement(s: Settings, now: string): D1PreparedStatement {
		return this.db
			.prepare(
				`INSERT INTO settings (user_id, salary_cents, payday, savings_goal_cents, daily_limit_cents, riel_per_dollar, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT (user_id) DO UPDATE SET
				   salary_cents = excluded.salary_cents, payday = excluded.payday,
				   savings_goal_cents = excluded.savings_goal_cents,
				   daily_limit_cents = excluded.daily_limit_cents, riel_per_dollar = excluded.riel_per_dollar,
				   blocked_at = NULL`,
			)
			.bind(this.userId, s.salaryCents, s.payday, s.savingsGoalCents, s.dailyLimitCents, s.rielPerDollar, now);
	}

	async update(field: EditableSetting, value: number): Promise<void> {
		await this.db.prepare(`UPDATE settings SET ${COLUMNS[field]} = ? WHERE user_id = ?`).bind(value, this.userId).run();
	}

	// Telegram said this person blocked the bot: stop scheduled messages.
	// Any message from them later clears it (see markActive).
	async markBlocked(now: string): Promise<void> {
		await this.db.prepare(`UPDATE settings SET blocked_at = ? WHERE user_id = ?`).bind(now, this.userId).run();
	}

	async markActive(): Promise<void> {
		await this.db.prepare(`UPDATE settings SET blocked_at = NULL WHERE user_id = ? AND blocked_at IS NOT NULL`).bind(this.userId).run();
	}

	deleteStatement(): D1PreparedStatement {
		return this.db.prepare(`DELETE FROM settings WHERE user_id = ?`).bind(this.userId);
	}
}
