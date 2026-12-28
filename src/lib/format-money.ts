import type { Currency } from "../models";

function withThousands(n: number): string {
	return String(n).replace(/\B(?=(\d{3})+$)/g, ",");
}

export function formatAmount(amount: number, currency: Currency): string {
	if (currency === "KHR") {
		return `${withThousands(amount)}៛`;
	}
	const dollars = Math.floor(amount / 100);
	const cents = amount % 100;
	return `$${withThousands(dollars)}.${String(cents).padStart(2, "0")}`;
}

export function usd(cents: number): string {
	return cents < 0 ? `-${formatAmount(-cents, "USD")}` : formatAmount(cents, "USD");
}
