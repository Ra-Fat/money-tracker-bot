// SQL for the `conversation` table: the question the bot is waiting for this
// user to answer (one row per user at most).
import type { Conversation } from "../../models";

export class ConversationRepository {
	constructor(
		private readonly db: D1Database,
		private readonly userId: number,
	) {}

	async get(): Promise<Conversation | null> {
		const row = await this.db
			.prepare(`SELECT step, data FROM conversation WHERE user_id = ?`)
			.bind(this.userId)
			.first<{ step: string; data: string }>();
		return row ? { step: row.step, data: JSON.parse(row.data) as Record<string, unknown> } : null;
	}

	async set(c: Conversation, now: string): Promise<void> {
		await this.db
			.prepare(
				`INSERT INTO conversation (user_id, step, data, updated_at) VALUES (?, ?, ?, ?)
				 ON CONFLICT (user_id) DO UPDATE SET step = excluded.step, data = excluded.data, updated_at = excluded.updated_at`,
			)
			.bind(this.userId, c.step, JSON.stringify(c.data), now)
			.run();
	}

	async clear(): Promise<void> {
		await this.clearStatement().run();
	}

	clearStatement(): D1PreparedStatement {
		return this.db.prepare(`DELETE FROM conversation WHERE user_id = ?`).bind(this.userId);
	}
}
