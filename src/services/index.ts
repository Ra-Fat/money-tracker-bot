import { Database } from "../db/database";
import { BillService } from "./bill.service";
import { ConversationService } from "./conversation.service";
import { ExpenseService } from "./expense.service";
import { HistoryService } from "./history.service";
import { LedgerService } from "./ledger.service";
import { SettingsService } from "./settings.service";

export interface Services {
	userId: number;
	ledger: LedgerService;
	expenses: ExpenseService;
	settings: SettingsService;
	conversation: ConversationService;
	history: HistoryService;
	bill: BillService;
}

export function createServices(d1: D1Database, userId: number): Services {
	const db = new Database(d1, userId);
	const ledger = new LedgerService(db);
	return {
		userId,
		ledger,
		expenses: new ExpenseService(db, ledger),
		settings: new SettingsService(db, ledger),
		conversation: new ConversationService(db),
		history: new HistoryService(db, ledger),
		bill: new BillService(db),
	};
}
