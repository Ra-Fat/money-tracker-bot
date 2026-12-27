// Turns one line you type ("lunch 8000r") into structured data.
// Pure function: text in, result out. No Telegram, no database, no dates.

import type { Currency } from "../models";

export type { Currency };

export interface ParsedExpense {
	description: string;
	// Whole numbers only, in the currency's smallest unit:
	// USD -> cents (1.5 => 150), KHR -> riel (8000r => 8000).
	amount: number;
	currency: Currency;
	// Started with "big": a rare, larger cost. Counts toward the month,
	// not toward the daily limit (that rule comes in Stage 5).
	isBig: boolean;
}

// Either a success with the expense, or a failure with a message for you.
export type ParseResult = { ok: true; expense: ParsedExpense } | { ok: false; error: string };

// Anything bigger is surely a typo (that's $100,000,000 or 10 billion riel).
const MAX_AMOUNT = 10_000_000_000;

// Reads the amount at the END of the line. Pieces, left to right:
//   (.*?)                         1: description: as short as possible, so the LAST number is the amount
//   \s*(\$)?\s*                   2: optional "$" before the number
//   (\d{1,3}(?:,\d{3})+|\d+)      3: the whole part: "8,000" or "8000"
//   (?:\.(\d+))?                  4: optional decimals after a dot: "5" in "1.5"
//   \s*(\$|riel|r|៛)?$            5: optional currency after the number, then end of line
// Flags: i = ignore case (R, RIEL), u = understand Unicode (the ៛ sign).
const AMOUNT_AT_END = /^(.*?)\s*(\$)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*(\$|riel|r|៛)?$/iu;

// Turns the matched pieces of an amount into whole minor units.
// Shared by parseLine (expenses) and parseAmount (answers like "500").
type AmountResult = { ok: true; amount: number; currency: Currency } | { ok: false; error: string };

function readAmount(
	line: string,
	dollarBefore: string | undefined,
	wholePart: string,
	decimals: string | undefined,
	suffix: string | undefined,
	allowZero: boolean,
): AmountResult {
	// Which currency? "$" or nothing = USD; r / riel / ៛ = KHR.
	const isRiel = suffix !== undefined && suffix !== "$";
	if (isRiel && dollarBefore) {
		return { ok: false, error: `"${line}" has both $ and riel. Use one.` };
	}
	const currency: Currency = isRiel ? "KHR" : "USD";

	// Build the amount from the TEXT, digit by digit, never through a decimal
	// number: "1.5" -> whole "1", decimals "5" -> 1 * 100 + 50 = 150 cents.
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
		const cents = Number((decimals ?? "").padEnd(2, "0")); // "5" -> "50", "" -> "00"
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
	// "  iced   latte  2.25 " -> "iced latte 2.25"
	const line = text.trim().replace(/\s+/g, " ");

	const match = AMOUNT_AT_END.exec(line);
	if (!match) {
		return { ok: false, error: `No amount found in "${line}". Example: lunch 8000r or coffee 1.5` };
	}
	const [, rawDescription = "", dollarBefore, wholePart = "", decimals, suffix] = match;

	const read = readAmount(line, dollarBefore, wholePart, decimals, suffix, false);
	if (!read.ok) return read;

	// "big shoes" -> isBig, description "shoes". Only the whole word "big",
	// so "bigmac" stays a normal expense.
	let words = rawDescription.split(" ").filter((w) => w !== "");
	const isBig = words[0]?.toLowerCase() === "big";
	if (isBig) words = words.slice(1);

	const description = words.join(" ");
	if (description === "") {
		return { ok: false, error: `What was "${line}" for? Example: lunch 8000r` };
	}

	return { ok: true, expense: { description, amount: read.amount, currency: read.currency, isBig } };
}

// Just an amount, nothing else: "500", "$500", "1.5", "2,000,000r".
// Used for answers to questions (salary, limit, ...). `allowZero` lets
// "0" mean "none" (for example, no savings goal).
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

// ---------------------------------------------------------------------------
// Several lines in one message
// ---------------------------------------------------------------------------

// All or nothing: either EVERY line is valid and you get all the expenses,
// or you get the list of errors and no expenses at all.
export type ParseMessageResult = { ok: true; expenses: ParsedExpense[] } | { ok: false; errors: string[] };

// One message is one batch (and later, one Undo). Keep batches a sane size.
const MAX_LINES = 50;

export function parseMessage(text: string): ParseMessageResult {
	// Split on line breaks ("\n", or "\r\n" from Windows), remember each line's
	// number AS YOU SEE IT (1-based, blank lines counted), then drop blank lines.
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

	// Check EVERY line (not stopping at the first error), so you can fix all
	// mistakes in one go.
	for (const line of lines) {
		const result = parseLine(line.content);
		if (result.ok) {
			expenses.push(result.expense);
		} else {
			// "Line 2: ..." helps in a long message; for a single line it's noise.
			errors.push(lines.length === 1 ? result.error : `Line ${line.number}: ${result.error}`);
		}
	}

	// The all-or-nothing rule: any error means no expenses are returned.
	if (errors.length > 0) {
		return { ok: false, errors };
	}
	return { ok: true, expenses };
}
