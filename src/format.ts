// Turns data into the text the bot sends you.
// Pure functions: data in, text out. No Telegram here, so it's easy to test.

import type { Currency, ParsedExpense } from "./parse";

// 1234567 -> "1,234,567". Adds a comma before every group of 3 digits
// counted from the right. (\B = "not at the start", (?=(\d{3})+$) = "followed
// by a multiple of 3 digits until the end".)
function withThousands(n: number): string {
	return String(n).replace(/\B(?=(\d{3})+$)/g, ",");
}

// Amounts are stored as whole numbers (cents for USD, riel for KHR).
// We split cents with integer math, never by dividing into a decimal:
// 150 -> 1 dollar and 50 cents -> "$1.50".
export function formatAmount(amount: number, currency: Currency): string {
	if (currency === "KHR") {
		return `${withThousands(amount)}៛`;
	}
	const dollars = Math.floor(amount / 100);
	const cents = amount % 100;
	return `$${withThousands(dollars)}.${String(cents).padStart(2, "0")}`;
}

// The reply after you send expenses (Stage 4: we only show what we understood).
export function formatParsedReply(expenses: ParsedExpense[]): string {
	const lines = expenses.map(
		(e) => `• ${e.description} — ${formatAmount(e.amount, e.currency)}${e.isBig ? " (big)" : ""}`,
	);
	return ["Got it (not saved yet):", ...lines].join("\n");
}

// The reply when some lines could not be read. With several errors we remind
// you of the all-or-nothing rule, so you know to resend the whole message.
export function formatErrors(errors: string[]): string {
	const list = errors.map((e) => `❌ ${e}`).join("\n");
	if (errors.length === 1) return list;
	return `${list}\n\nNothing was saved. Fix the lines and send the whole message again.`;
}

// The reply to /start.
export const HELP_TEXT = [
	"Hi! Send me what you spent, one per line:",
	"",
	"lunch 8000r   → riel",
	"coffee 1.5    → dollars (no currency = $)",
	"big shoes 25  → a rare, larger cost (not counted in the daily limit)",
	"",
	"You can send several lines in one message.",
].join("\n");
