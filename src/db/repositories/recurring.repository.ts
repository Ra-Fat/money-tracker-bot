import type { NewRecurring, Recurring } from "../../models";

const COLUMNS = `id, description, category, amount, currency, every, day, created_at AS createdAt`;

export class RecurringRepository {
	constructor(
		private readonly db: D1Database,
		private readonly userId: number,
	) {}

	async list(): Promise<Recurring[]> {
		const { results } = await this.db
			.prepare(`SELECT ${COLUMNS} FROM recurring WHERE user_id = ? ORDER BY id`)
			.bind(this.userId)
			.all<Recurring>();
		return results;
	}

	async add(r: NewRecurring, now: string): Promise<Recurring> {
		const row = await this.db
			.prepare(
				`INSERT INTO recurring (user_id, description, category, amount, currency, every, day, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${COLUMNS}`,
			)
			.bind(this.userId, r.description, r.category, r.amount, r.currency, r.every, r.day, now)
			.first<Recurring>();
		return row!;
	}

	async remove(id: number): Promise<boolean> {
		const result = await this.db.prepare(`DELETE FROM recurring WHERE user_id = ? AND id = ?`).bind(this.userId, id).run();
		return result.meta.changes > 0;
	}

	deleteAllStatement(): D1PreparedStatement {
		return this.db.prepare(`DELETE FROM recurring WHERE user_id = ?`).bind(this.userId);
	}
}
