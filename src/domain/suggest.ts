export interface Cost {
	description: string;
	amountCents: number;
	every: { count: number; unit: "day" | "week" | "month" };
	monthlyCents: number;
}

export function monthlyFromEvery(cents: number, count: number, unit: "day" | "week" | "month"): number {
	if (unit === "month") return Math.round(cents / count);
	const days = unit === "week" ? count * 7 : count;
	return Math.round((cents * 365) / (12 * days));
}

export interface Suggestion {
	costs: Cost[];
	totalMonthlyCents: number;
	bufferCents: number;
	freeCents: number;
	suggestedGoalCents: number;
	ruleGoalCents: number;
	suggestedLimitCents: number;
}

function floorTo(cents: number, step: number): number {
	return Math.max(0, Math.floor(cents / step) * step);
}

export function suggest(salaryCents: number, costs: Cost[]): Suggestion {
	const totalMonthlyCents = costs.reduce((sum, c) => sum + c.monthlyCents, 0);
	const bufferCents = Math.round(totalMonthlyCents / 10);
	const freeCents = salaryCents - totalMonthlyCents - bufferCents;
	const suggestedGoalCents = freeCents > 0 ? floorTo(Math.floor((freeCents * 7) / 10), 500) : 0;
	const ruleGoalCents = floorTo(Math.floor(salaryCents / 5), 500);

	const perDay = Math.ceil(((totalMonthlyCents + bufferCents) * 12) / 365);
	const suggestedLimitCents = Math.max(50, Math.ceil(perDay / 50) * 50);
	return { costs, totalMonthlyCents, bufferCents, freeCents, suggestedGoalCents, ruleGoalCents, suggestedLimitCents };
}

export function everyLabel(every: Cost["every"]): string {
	return every.count === 1 ? `a ${every.unit}` : `every ${every.count} ${every.unit}s`;
}
