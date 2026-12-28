// SQL for the `months` table. Every query is limited to this repository's user.
import type { Month } from "../../models";

const COLUMNS = `period_start AS periodStart, period_end AS periodEnd, budget_cents AS budgetCents,
	savings_goal_cents AS savingsGoalCents, is_first AS isFirst`;

// SQLite has no boolean type: is_first is stored as 0 or 1.
type MonthRow = Omit<Month, "isFirst"> & { isFirst: number };
const toMonth = (row: MonthRow): Month => ({ ...row, isFirst: row.isFirst === 1 });

export class MonthRepository {
	constructor(
		private readonly db: D1Database,
		private readonly userId: number,
	) {}

	async get(periodStart: string): Promise<Month | null> {
		const row = await this.db
			.prepare(`SELECT ${COLUMNS} FROM months WHERE user_id = ? AND period_start = ?`)
			.bind(this.userId, periodStart)
			.first<MonthRow>();
		return row ? toMonth(row) : null;
	}

	async all(): Promise<Month[]> {
		const { results } = await this.db
			.prepare(`SELECT ${COLUMNS} FROM months WHERE user_id = ? ORDER BY period_start`)
			.bind(this.userId)
			.all<MonthRow>();
		return results.map(toMonth);
	}

	// Insert a month, or update its budget and goal if it exists. A statement,
	// so it can join a transaction.
	saveStatement(m: Month): D1PreparedStatement {
		return this.db
			.prepare(
				`INSERT INTO months (user_id, period_start, period_end, budget_cents, savings_goal_cents, is_first)
				 VALUES (?, ?, ?, ?, ?, ?)
				 ON CONFLICT (user_id, period_start) DO UPDATE SET
				   budget_cents = excluded.budget_cents, savings_goal_cents = excluded.savings_goal_cents`,
			)
			.bind(this.userId, m.periodStart, m.periodEnd, m.budgetCents, m.savingsGoalCents, m.isFirst ? 1 : 0);
	}

	async save(m: Month): Promise<void> {
		await this.saveStatement(m).run();
	}

	deleteAllStatement(): D1PreparedStatement {
		return this.db.prepare(`DELETE FROM months WHERE user_id = ?`).bind(this.userId);
	}
}
