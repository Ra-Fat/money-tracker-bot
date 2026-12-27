// SQL for the `conversation` table: the question the bot is waiting for.
import type { Conversation } from "../../models";

export class ConversationRepository {
	constructor(private readonly db: D1Database) {}

	async get(): Promise<Conversation | null> {
		const row = await this.db.prepare(`SELECT step, data FROM conversation WHERE id = 1`).first<{ step: string; data: string }>();
		return row ? { step: row.step, data: JSON.parse(row.data) as Record<string, unknown> } : null;
	}

	async set(c: Conversation, now: string): Promise<void> {
		await this.db
			.prepare(
				`INSERT INTO conversation (id, step, data, updated_at) VALUES (1, ?, ?, ?)
				 ON CONFLICT (id) DO UPDATE SET step = excluded.step, data = excluded.data, updated_at = excluded.updated_at`,
			)
			.bind(c.step, JSON.stringify(c.data), now)
			.run();
	}

	async clear(): Promise<void> {
		await this.db.prepare(`DELETE FROM conversation WHERE id = 1`).run();
	}
}
