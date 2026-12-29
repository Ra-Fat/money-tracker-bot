import { Database } from "../db/database";
import { BillService } from "./bill.service";
import { ConversationService } from "./conversation.service";
import { ExpenseService } from "./expense.service";
import { HistoryService } from "./history.service";
import { LedgerService } from "./ledger.service";
import { PreferencesService } from "./preferences.service";
import { RecurringService } from "./recurring.service";
import { SettingsService } from "./settings.service";

export interface Services {
	userId: number;
	ledger: LedgerService;
	expenses: ExpenseService;
	settings: SettingsService;
	conversation: ConversationService;
	history: HistoryService;
	bill: BillService;
	recurring: RecurringService;
	preferences: PreferencesService;
}

export function createServices(d1: D1Database, userId: number): Services {
	const db = new Database(d1, userId);
	const ledger = new LedgerService(db);
	const expenses = new ExpenseService(db, ledger);
	return {
		userId,
		ledger,
		expenses,
		recurring: new RecurringService(db, expenses),
		preferences: new PreferencesService(db),
		settings: new SettingsService(db, ledger),
		conversation: new ConversationService(db),
		history: new HistoryService(db, ledger),
		bill: new BillService(db),
	};
}
