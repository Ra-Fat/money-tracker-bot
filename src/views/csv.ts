import type { Expense } from "../models";

const HEADER = ["date", "category", "description", "amount", "currency", "riel_per_dollar", "usd", "big"];

function cell(value: string | number): string {
	let text = String(value);
	if (/^[=+\-@]/.test(text)) text = `'${text}`;
	return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function expensesToCsv(expenses: Expense[]): string {
	const rows = expenses.map((e) => [
		e.localDate,
		e.category,
		e.description,
		e.currency === "USD" ? (e.originalAmount / 100).toFixed(2) : e.originalAmount,
		e.currency,
		e.rielPerDollar,
		(e.usdCents / 100).toFixed(2),
		e.isBig ? "yes" : "no",
	]);
	return [HEADER, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
