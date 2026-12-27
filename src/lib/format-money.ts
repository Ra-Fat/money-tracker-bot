// Money as text: "$1,234.56" and "8,000៛". Pure, used by every layer that
// shows amounts (messages, the PDF bill, service error messages).

import type { Currency } from "../models";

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

// Dollars from cents, shorter name for the many places that need it.
export function usd(cents: number): string {
	return cents < 0 ? `-${formatAmount(-cents, "USD")}` : formatAmount(cents, "USD");
}
