// All of a person's expenses as a CSV file (opens in Excel / Google Sheets).

import type { Expense } from "../models";

const HEADER = ["date", "description", "amount", "currency", "riel_per_dollar", "usd", "big"];

// Quote a cell when it holds a comma, quote or line break (RFC 4180), and
// neutralise a leading = + - @ so a spreadsheet never runs it as a formula.
function cell(value: string | number): string {
	let text = String(value);
	if (/^[=+\-@]/.test(text)) text = `'${text}`;
	return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function expensesToCsv(expenses: Expense[]): string {
	const rows = expenses.map((e) => [
		e.localDate,
		e.description,
		e.currency === "USD" ? (e.originalAmount / 100).toFixed(2) : e.originalAmount, // what you typed
		e.currency,
		e.rielPerDollar,
		(e.usdCents / 100).toFixed(2),
		e.isBig ? "yes" : "no",
	]);
	return [HEADER, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
