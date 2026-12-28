// The database "session" for ONE user: a repository per table, all sharing
// the same D1 connection and all limited to that user's rows. Services receive
// it instead of the raw D1Database, so SQL stays inside db/repositories/ and
// no query can forget the "WHERE user_id = ?".
//
// D1 basics used by the repositories:
//   db.prepare(sql).bind(a, b)  a statement with ? placeholders filled in
//                               (never string concatenation, so text you type
//                               can't break the SQL)
//   .first<T>() / .all<T>()     one row (or null) / { results: T[] }
//   .run()                      INSERT/UPDATE/DELETE, { meta: { changes } }
//   db.batch([...])             several statements in ONE transaction

import { ConversationRepository } from "./repositories/conversation.repository";
import { ExpenseRepository } from "./repositories/expense.repository";
import { MonthRepository } from "./repositories/month.repository";
import { NoSpendRepository } from "./repositories/no-spend.repository";
import { SettingsRepository } from "./repositories/settings.repository";

export class Database {
	readonly settings: SettingsRepository;
	readonly months: MonthRepository;
	readonly expenses: ExpenseRepository;
	readonly noSpend: NoSpendRepository;
	readonly conversation: ConversationRepository;

	constructor(
		private readonly d1: D1Database,
		readonly userId: number,
	) {
		this.settings = new SettingsRepository(d1, userId);
		this.months = new MonthRepository(d1, userId);
		this.expenses = new ExpenseRepository(d1, userId);
		this.noSpend = new NoSpendRepository(d1, userId);
		this.conversation = new ConversationRepository(d1, userId);
	}

	// Runs statements from any repositories in ONE transaction.
	async transaction(statements: D1PreparedStatement[]): Promise<D1Result[]> {
		return this.d1.batch(statements);
	}

	// "Start over": deletes every row of THIS user, in one transaction.
	// Other people's data is untouched.
	async deleteAllUserData(): Promise<void> {
		await this.transaction([
			this.expenses.deleteBetweenStatement("0000-01-01", "9999-12-31"),
			this.noSpend.deleteBetweenStatement("0000-01-01", "9999-12-31"),
			this.months.deleteAllStatement(),
			this.settings.deleteStatement(),
			this.conversation.clearStatement(),
		]);
	}
}
