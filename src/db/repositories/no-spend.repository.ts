// SQL for the `no_spend_days` table: days you tapped "Spent nothing today".
// Every query is limited to this repository's user.
export class NoSpendRepository {
	constructor(
		private readonly db: D1Database,
		private readonly userId: number,
	) {}

	async mark(date: string, now: string): Promise<void> {
		await this.db
			.prepare(`INSERT INTO no_spend_days (user_id, local_date, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING`)
			.bind(this.userId, date, now)
			.run();
	}

	async datesBetween(start: string, end: string): Promise<Set<string>> {
		const { results } = await this.db
			.prepare(`SELECT local_date AS date FROM no_spend_days WHERE user_id = ? AND local_date BETWEEN ? AND ?`)
			.bind(this.userId, start, end)
			.all<{ date: string }>();
		return new Set(results.map((r) => r.date));
	}

	// Logged = at least one expense OR "Spent nothing" tapped that day.
	async hasLoggedOn(date: string): Promise<boolean> {
		const row = await this.db
			.prepare(
				`SELECT EXISTS (SELECT 1 FROM expenses WHERE user_id = ?1 AND local_date = ?2)
				     OR EXISTS (SELECT 1 FROM no_spend_days WHERE user_id = ?1 AND local_date = ?2) AS logged`,
			)
			.bind(this.userId, date)
			.first<{ logged: number }>();
		return row?.logged === 1;
	}

	deleteBetweenStatement(start: string, end: string): D1PreparedStatement {
		return this.db.prepare(`DELETE FROM no_spend_days WHERE user_id = ? AND local_date BETWEEN ? AND ?`).bind(this.userId, start, end);
	}
}
