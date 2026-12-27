// SQL for the `no_spend_days` table: days you tapped "Spent nothing today".
export class NoSpendRepository {
	constructor(private readonly db: D1Database) {}

	async mark(date: string, now: string): Promise<void> {
		await this.db
			.prepare(`INSERT INTO no_spend_days (local_date, created_at) VALUES (?, ?) ON CONFLICT DO NOTHING`)
			.bind(date, now)
			.run();
	}

	async datesBetween(start: string, end: string): Promise<Set<string>> {
		const { results } = await this.db
			.prepare(`SELECT local_date AS date FROM no_spend_days WHERE local_date BETWEEN ? AND ?`)
			.bind(start, end)
			.all<{ date: string }>();
		return new Set(results.map((r) => r.date));
	}

	// Logged = at least one expense OR "Spent nothing" tapped that day.
	async hasLoggedOn(date: string): Promise<boolean> {
		const row = await this.db
			.prepare(
				`SELECT EXISTS (SELECT 1 FROM expenses WHERE local_date = ?1)
				     OR EXISTS (SELECT 1 FROM no_spend_days WHERE local_date = ?1) AS logged`,
			)
			.bind(date)
			.first<{ logged: number }>();
		return row?.logged === 1;
	}

	deleteBetweenStatement(start: string, end: string): D1PreparedStatement {
		return this.db.prepare(`DELETE FROM no_spend_days WHERE local_date BETWEEN ? AND ?`).bind(start, end);
	}
}
