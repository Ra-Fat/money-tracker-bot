// "Help me decide": from what you spend in a day, on fuel and on internet and
// phone, suggest a savings goal and a daily limit.
//
// Pure functions: numbers in, numbers out. These are ESTIMATES for a
// suggestion, not ledger money, but results are still whole cents.

export interface Cost {
	description: string;
	amountCents: number; // one payment, in US cents
	every: { count: number; unit: "day" | "week" | "month" };
	monthlyCents: number; // what it costs in an average month
}

// Average month = 365 / 12 = 30.42 days.
export function monthlyFromEvery(cents: number, count: number, unit: "day" | "week" | "month"): number {
	if (unit === "month") return Math.round(cents / count);
	const days = unit === "week" ? count * 7 : count;
	return Math.round((cents * 365) / (12 * days));
}

export interface Suggestion {
	costs: Cost[];
	totalMonthlyCents: number; // all regular costs in a month
	bufferCents: number; // +10% for things you didn't list
	freeCents: number; // salary − costs − buffer (can be negative)
	suggestedGoalCents: number; // 70% of the free money, rounded down to $5
	ruleGoalCents: number; // the common "save 20% of income" rule, rounded down to $5
	suggestedLimitCents: number; // your costs + 10% per day, rounded up to $0.50
}

function floorTo(cents: number, step: number): number {
	return Math.max(0, Math.floor(cents / step) * step);
}

// The idea: estimate what you really need each month, add 10% for surprises,
// and suggest saving 70% of what's left. The other 30% stays as room for
// unplanned or fun spending, so the goal is realistic, not painful.
export function suggest(salaryCents: number, costs: Cost[]): Suggestion {
	const totalMonthlyCents = costs.reduce((sum, c) => sum + c.monthlyCents, 0);
	const bufferCents = Math.round(totalMonthlyCents / 10);
	const freeCents = salaryCents - totalMonthlyCents - bufferCents;
	const suggestedGoalCents = freeCents > 0 ? floorTo(Math.floor((freeCents * 7) / 10), 500) : 0;
	const ruleGoalCents = floorTo(Math.floor(salaryCents / 5), 500);
	// The limit covers what you really spend in a day (fuel and bills spread
	// over the days, +10%), so the money you don't spend is extra savings.
	const perDay = Math.ceil(((totalMonthlyCents + bufferCents) * 12) / 365);
	const suggestedLimitCents = Math.max(50, Math.ceil(perDay / 50) * 50);
	return { costs, totalMonthlyCents, bufferCents, freeCents, suggestedGoalCents, ruleGoalCents, suggestedLimitCents };
}

// "a day", "a week", "every 3 days", "every 2 months".
export function everyLabel(every: Cost["every"]): string {
	return every.count === 1 ? `a ${every.unit}` : `every ${every.count} ${every.unit}s`;
}
