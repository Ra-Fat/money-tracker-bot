export type JobRunStatus = "done" | "blocked" | "failed";

export class UserDirectoryRepository {
	constructor(private readonly db: D1Database) {}

	async dueUserIds(job: string, forDate: string, limit: number): Promise<number[]> {
		const { results } = await this.db
			.prepare(
				`SELECT s.user_id AS userId FROM settings s
				 WHERE s.blocked_at IS NULL
				   AND (? <> 'recurring' OR EXISTS (SELECT 1 FROM recurring c WHERE c.user_id = s.user_id))
				   AND NOT EXISTS (SELECT 1 FROM job_runs r WHERE r.job = ? AND r.for_date = ? AND r.user_id = s.user_id)
				 ORDER BY s.user_id LIMIT ?`,
			)
			.bind(job, job, forDate, limit)
			.all<{ userId: number }>();
		return results.map((r) => r.userId);
	}

	async recordRun(userId: number, job: string, forDate: string, status: JobRunStatus, now: string): Promise<void> {
		await this.db
			.prepare(`INSERT INTO job_runs (user_id, job, for_date, status, done_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
			.bind(userId, job, forDate, status, now)
			.run();
	}

	async deleteRunsBefore(date: string): Promise<void> {
		await this.db.prepare(`DELETE FROM job_runs WHERE for_date < ?`).bind(date).run();
	}
}
