export type Currency = "USD" | "KHR";

export interface NewExpense {
	localDate: string;
	createdAt: string;
	description: string;
	originalAmount: number;
	currency: Currency;
	rielPerDollar: number;
	usdCents: number;
	isBig: boolean;
}

export interface Expense extends NewExpense {
	id: number;
	batchId: string;
}

export interface Totals {
	dailyCents: number;
	bigCents: number;
}
