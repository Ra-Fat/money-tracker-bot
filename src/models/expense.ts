// An expense, as stored in the `expenses` table (migrations/0001_init.sql).

// "USD" amounts are in cents; "KHR" amounts are in whole riel.
export type Currency = "USD" | "KHR";

// A row before it is saved (no id or batch yet).
export interface NewExpense {
	localDate: string; // "YYYY-MM-DD", Phnom Penh time
	createdAt: string; // ISO time the message was sent
	description: string;
	originalAmount: number; // what you typed: cents for USD, riel for KHR
	currency: Currency;
	rielPerDollar: number; // the rate used, kept so old rows never change
	usdCents: number; // converted amount, what all totals use
	isBig: boolean; // "big shoes 25": counts for the month, not the daily limit
}

// A saved row.
export interface Expense extends NewExpense {
	id: number;
	batchId: string; // every line of one message shares it (Undo removes the batch)
}

// Totals for a date range, split the way the money rules need.
export interface Totals {
	dailyCents: number; // normal expenses (count toward the daily limit)
	bigCents: number; // "big" expenses (month only)
}
