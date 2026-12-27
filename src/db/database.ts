// The database "session": one object that holds a repository per table, all
// sharing the same D1 connection. Services receive it instead of the raw
// D1Database, so SQL stays inside db/repositories/ and nowhere else.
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

// Every table, for "start over" (and the tests' clean-up).
export const ALL_TABLES = ["expenses", "no_spend_days", "months", "settings", "conversation"] as const;

export class Database {
	readonly settings: SettingsRepository;
	readonly months: MonthRepository;
	readonly expenses: ExpenseRepository;
	readonly noSpend: NoSpendRepository;
	readonly conversation: ConversationRepository;

	constructor(private readonly d1: D1Database) {
		this.settings = new SettingsRepository(d1);
		this.months = new MonthRepository(d1);
		this.expenses = new ExpenseRepository(d1);
		this.noSpend = new NoSpendRepository(d1);
		this.conversation = new ConversationRepository(d1);
	}

	// Runs statements from any repositories in ONE transaction.
	async transaction(statements: D1PreparedStatement[]): Promise<D1Result[]> {
		return this.d1.batch(statements);
	}

	// Empties every table, in one transaction.
	async wipe(): Promise<void> {
		await this.d1.batch(ALL_TABLES.map((t) => this.d1.prepare(`DELETE FROM ${t}`)));
	}
}
