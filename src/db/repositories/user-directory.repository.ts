// The only repository that looks ACROSS users: the scheduled jobs use it to
// find who to message. It returns user ids only; each person's data is then
// read through their own Database session.
export class UserDirectoryRepository {
	constructor(private readonly db: D1Database) {}

	// Everyone who finished setup and hasn't blocked the bot.
	async activeUserIds(): Promise<number[]> {
		const { results } = await this.db
			.prepare(`SELECT user_id AS userId FROM settings WHERE blocked_at IS NULL ORDER BY user_id`)
			.all<{ userId: number }>();
		return results.map((r) => r.userId);
	}
}
