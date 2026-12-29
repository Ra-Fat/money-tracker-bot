import { ConversationRepository } from "./repositories/conversation.repository";
import { ExpenseRepository } from "./repositories/expense.repository";
import { MonthRepository } from "./repositories/month.repository";
import { NoSpendRepository } from "./repositories/no-spend.repository";
import { PreferencesRepository } from "./repositories/preferences.repository";
import { RecurringRepository } from "./repositories/recurring.repository";
import { SettingsRepository } from "./repositories/settings.repository";

export class Database {
	readonly settings: SettingsRepository;
	readonly months: MonthRepository;
	readonly expenses: ExpenseRepository;
	readonly noSpend: NoSpendRepository;
	readonly conversation: ConversationRepository;
	readonly recurring: RecurringRepository;
	readonly preferences: PreferencesRepository;

	constructor(
		private readonly d1: D1Database,
		readonly userId: number,
	) {
		this.settings = new SettingsRepository(d1, userId);
		this.months = new MonthRepository(d1, userId);
		this.expenses = new ExpenseRepository(d1, userId);
		this.noSpend = new NoSpendRepository(d1, userId);
		this.conversation = new ConversationRepository(d1, userId);
		this.recurring = new RecurringRepository(d1, userId);
		this.preferences = new PreferencesRepository(d1, userId);
	}

	async transaction(statements: D1PreparedStatement[]): Promise<D1Result[]> {
		return this.d1.batch(statements);
	}

	async deleteAllUserData(): Promise<void> {
		await this.transaction([
			this.expenses.deleteBetweenStatement("0000-01-01", "9999-12-31"),
			this.noSpend.deleteBetweenStatement("0000-01-01", "9999-12-31"),
			this.months.deleteAllStatement(),
			this.settings.deleteStatement(),
			this.conversation.clearStatement(),
			this.recurring.deleteAllStatement(),
			this.preferences.deleteStatement(),
		]);
	}
}
