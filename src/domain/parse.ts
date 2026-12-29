import type { Category, Currency } from "../models";

export type { Currency };

export interface ParsedExpense {
	description: string;

	amount: number;
	currency: Currency;

	isBig: boolean;

	category?: Category;
}

export type ParseResult = { ok: true; expense: ParsedExpense } | { ok: false; error: string };

const MAX_AMOUNT = 10_000_000_000;

const AMOUNT_AT_END = /^(.*?)\s*(\$)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*(\$|riel|r|៛)?$/iu;

type AmountResult = { ok: true; amount: number; currency: Currency } | { ok: false; error: string };

function readAmount(
	line: string,
	dollarBefore: string | undefined,
	wholePart: string,
	decimals: string | undefined,
	suffix: string | undefined,
	allowZero: boolean,
): AmountResult {
	const isRiel = suffix !== undefined && suffix !== "$";
	if (isRiel && dollarBefore) {
		return { ok: false, error: `"${line}" has both $ and riel. Use one.` };
	}
	const currency: Currency = isRiel ? "KHR" : "USD";

	const whole = Number(wholePart.replaceAll(",", ""));
	let amount: number;
	if (currency === "KHR") {
		if (decimals !== undefined) {
			return { ok: false, error: `Riel has no decimals: "${line}". Example: lunch 8000r` };
		}
		amount = whole;
	} else {
		if (decimals !== undefined && decimals.length > 2) {
			return { ok: false, error: `Dollars can have at most 2 decimals: "${line}"` };
		}
		const cents = Number((decimals ?? "").padEnd(2, "0"));
		amount = whole * 100 + cents;
	}

	if (amount < 0 || (amount === 0 && !allowZero)) {
		return { ok: false, error: `The amount must be more than 0: "${line}"` };
	}
	if (amount > MAX_AMOUNT) {
		return { ok: false, error: `That amount looks too large: "${line}"` };
	}
	return { ok: true, amount, currency };
}

export function parseLine(text: string): ParseResult {
	const line = text.trim().replace(/\s+/g, " ");

	const match = AMOUNT_AT_END.exec(line);
	if (!match) {
		return { ok: false, error: `No amount found in "${line}". Example: lunch 8000r or coffee 1.5` };
	}
	const [, rawDescription = "", dollarBefore, wholePart = "", decimals, suffix] = match;

	const read = readAmount(line, dollarBefore, wholePart, decimals, suffix, false);
	if (!read.ok) return read;

	let words = rawDescription.split(" ").filter((w) => w !== "");
	const isBig = words[0]?.toLowerCase() === "big";
	if (isBig) words = words.slice(1);

	const description = words.join(" ");
	if (description === "") {
		return { ok: false, error: `What was "${line}" for? Example: lunch 8000r` };
	}

	return { ok: true, expense: { description, amount: read.amount, currency: read.currency, isBig } };
}

const AMOUNT_ONLY = /^(\$)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*(\$|riel|r|៛)?$/iu;

export type ParseAmountResult = { ok: true; amount: number; currency: Currency } | { ok: false; error: string };

export function parseAmount(text: string, allowZero = false): ParseAmountResult {
	const line = text.trim().replace(/\s+/g, " ");
	const match = AMOUNT_ONLY.exec(line);
	if (!match) {
		return { ok: false, error: `Please send just an amount, for example 500 or 2,000,000r.` };
	}
	const [, dollarBefore, wholePart = "", decimals, suffix] = match;
	return readAmount(line, dollarBefore, wholePart, decimals, suffix, allowZero);
}

export type ParseMessageResult = { ok: true; expenses: ParsedExpense[] } | { ok: false; errors: string[] };

const MAX_LINES = 50;

export function parseMessage(text: string): ParseMessageResult {
	const lines = text
		.split(/\r?\n/)
		.map((content, index) => ({ number: index + 1, content }))
		.filter((line) => line.content.trim() !== "");

	if (lines.length === 0) {
		return { ok: false, errors: ["Send an expense, for example: lunch 8000r"] };
	}
	if (lines.length > MAX_LINES) {
		return { ok: false, errors: [`Please send at most ${MAX_LINES} lines at once.`] };
	}

	const expenses: ParsedExpense[] = [];
	const errors: string[] = [];

	for (const line of lines) {
		const result = parseLine(line.content);
		if (result.ok) {
			expenses.push(result.expense);
		} else {
			errors.push(lines.length === 1 ? result.error : `Line ${line.number}: ${result.error}`);
		}
	}

	if (errors.length > 0) {
		return { ok: false, errors };
	}
	return { ok: true, expenses };
}
