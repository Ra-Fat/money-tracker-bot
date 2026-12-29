import type { Category, Currency } from "./expense";

export type Every = "month" | "week";

export interface NewRecurring {
	description: string;
	category: Category;
	amount: number;
	currency: Currency;
	every: Every;
	day: number;
}

export interface Recurring extends NewRecurring {
	id: number;
	createdAt: string;
}
