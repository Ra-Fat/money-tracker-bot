import { fail, type Failure } from "../lib/message";
import type { Category, Currency } from "../models";

export type { Currency };

export interface ParsedExpense {
	description: string;

	amount: number;
	currency: Currency;

	isBig: boolean;

	category?: Category;
}

export type ParseResult = { ok: true; expense: ParsedExpense } | Failure;

const MAX_AMOUNT = 10_000_000_000;

const AMOUNT_AT_END = /^(.*?)\s*(\$)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*(\$|riel|r|៛|រៀល)?$/iu;

type AmountResult = { ok: true; amount: number; currency: Currency } | Failure;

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
		return fail('"{0}" has both $ and riel. Use one.', line);
	}
	const currency: Currency = isRiel ? "KHR" : "USD";

	const whole = Number(wholePart.replaceAll(",", ""));
	let amount: number;
	if (currency === "KHR") {
		if (decimals !== undefined) {
			return fail('Riel has no decimals: "{0}". Example: lunch 8000r', line);
		}
		amount = whole;
	} else {
		if (decimals !== undefined && decimals.length > 2) {
			return fail('Dollars can have at most 2 decimals: "{0}"', line);
		}
		const cents = Number((decimals ?? "").padEnd(2, "0"));
		amount = whole * 100 + cents;
	}

	if (amount < 0 || (amount === 0 && !allowZero)) {
		return fail('The amount must be more than 0: "{0}"', line);
	}
	if (amount > MAX_AMOUNT) {
		return fail('That amount looks too large: "{0}"', line);
	}
	return { ok: true, amount, currency };
}

export function toAsciiDigits(text: string): string {
	return text.replace(/[០-៩]/g, (d) => String(d.charCodeAt(0) - 0x17e0));
}

export function parseLine(text: string): ParseResult {
	const line = toAsciiDigits(text).trim().replace(/\s+/g, " ");

	const match = AMOUNT_AT_END.exec(line);
	if (!match) {
		return fail('No amount found in "{0}". Example: lunch 8000r or coffee 1.5', line);
	}
	const [, rawDescription = "", dollarBefore, wholePart = "", decimals, suffix] = match;

	const read = readAmount(line, dollarBefore, wholePart, decimals, suffix, false);
	if (!read.ok) return read;

	let words = rawDescription.split(" ").filter((w) => w !== "");
	const isBig = words[0]?.toLowerCase() === "big";
	if (isBig) words = words.slice(1);

	const description = words.join(" ");
	if (description === "") {
		return fail('What was "{0}" for? Example: lunch 8000r', line);
	}

	return { ok: true, expense: { description, amount: read.amount, currency: read.currency, isBig } };
}

const AMOUNT_ONLY = /^(\$)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*(\$|riel|r|៛|រៀល)?$/iu;

export type ParseAmountResult = { ok: true; amount: number; currency: Currency } | Failure;

export function parseAmount(text: string, allowZero = false): ParseAmountResult {
	const line = toAsciiDigits(text).trim().replace(/\s+/g, " ");
	const match = AMOUNT_ONLY.exec(line);
	if (!match) {
		return fail("Please send just an amount, for example 500 or 2,000,000r.");
	}
	const [, dollarBefore, wholePart = "", decimals, suffix] = match;
	return readAmount(line, dollarBefore, wholePart, decimals, suffix, allowZero);
}

export type ParseMessageResult = { ok: true; expenses: ParsedExpense[] } | { ok: false; errors: string[] };

const MAX_LINES = 50;

export function parseMessage(text: string, translate: (f: Failure) => string = (f) => f.error): ParseMessageResult {
	const lines = text
		.split(/\r?\n/)
		.map((content, index) => ({ number: index + 1, content }))
		.filter((line) => line.content.trim() !== "");

	if (lines.length === 0) {
		return { ok: false, errors: [translate(fail("Send an expense, for example: lunch 8000r"))] };
	}
	if (lines.length > MAX_LINES) {
		return { ok: false, errors: [translate(fail("Please send at most {0} lines at once.", MAX_LINES))] };
	}

	const expenses: ParsedExpense[] = [];
	const errors: string[] = [];

	for (const line of lines) {
		const result = parseLine(line.content);
		if (result.ok) {
			expenses.push(result.expense);
		} else {
			errors.push(lines.length === 1 ? translate(result) : translate(fail("Line {0}: {1}", line.number, translate(result))));
		}
	}

	if (errors.length > 0) {
		return { ok: false, errors };
	}
	return { ok: true, expenses };
}

export const RIEL_CHECK_MIN_DOLLARS = 1000;

export function maybeForgotRiel(text: string): boolean {
	const line = toAsciiDigits(text).trim().replace(/\s+/g, " ");
	const match = AMOUNT_AT_END.exec(line);
	if (!match) return false;
	const [, , dollarBefore, wholePart = "", decimals, suffix] = match;
	if (dollarBefore || suffix || decimals !== undefined) return false;
	return Number(wholePart.replaceAll(",", "")) >= RIEL_CHECK_MIN_DOLLARS;
}

export function linesNeedingCurrency(text: string): string[] {
	return text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== "" && maybeForgotRiel(l));
}

export function withCurrency(text: string, currency: Currency): string {
	return text
		.split(/\r?\n/)
		.map((l) => (maybeForgotRiel(l) ? `${l.trimEnd()}${currency === "KHR" ? "r" : "$"}` : l))
		.join("\n");
}
