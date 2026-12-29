import type { Lang } from "../../i18n";

export class PreferencesRepository {
	constructor(
		private readonly db: D1Database,
		private readonly userId: number,
	) {}

	async language(): Promise<Lang | null> {
		const row = await this.db.prepare(`SELECT language FROM preferences WHERE user_id = ?`).bind(this.userId).first<{ language: Lang }>();
		return row?.language ?? null;
	}

	async setLanguage(language: Lang, now: string): Promise<void> {
		await this.db
			.prepare(
				`INSERT INTO preferences (user_id, language, updated_at) VALUES (?, ?, ?)
				 ON CONFLICT (user_id) DO UPDATE SET language = excluded.language, updated_at = excluded.updated_at`,
			)
			.bind(this.userId, language, now)
			.run();
	}

	deleteStatement(): D1PreparedStatement {
		return this.db.prepare(`DELETE FROM preferences WHERE user_id = ?`).bind(this.userId);
	}
}
