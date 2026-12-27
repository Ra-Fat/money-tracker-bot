// The monthly bill: collects a month's expenses, computes the report
// (domain/report.ts) and draws it as a PDF (views/bill.view.ts).

import type { Database } from "../db/database";
import { buildReport, type Report } from "../domain/report";
import type { Month, Settings } from "../models";
import { renderBill } from "../views/bill.view";

export interface Bill {
	bytes: Uint8Array;
	fileName: string;
	report: Report;
}

export class BillService {
	constructor(private readonly db: Database) {}

	async build(settings: Settings, month: Month, today: string): Promise<Bill> {
		const expenses = await this.db.expenses.listBetween(month.periodStart, month.periodEnd);
		const report = buildReport(month, expenses, settings.dailyLimitCents, today);
		return { bytes: renderBill(report), fileName: `money-report-${month.periodStart}.pdf`, report };
	}
}
