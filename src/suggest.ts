// "Help me decide": you list your regular costs with how often they happen,
// and we suggest a savings goal and a daily limit.
//
//   food 4 a day              -> $4.00 every 1 day
//   internet 1 a week         -> $1.00 every 7 days
//   fuel 2.5 every 3 days     -> $2.50 every 3 days
//   phone 20,000r a month     -> 20,000៛ every month
//
// Pure functions: text and numbers in, numbers out. These are ESTIMATES for a
// suggestion, not ledger money, but results are still whole cents.

import { toUsdCents } from "./money";
import { parseLine } from "./parse";

export interface Cost {
	description: string;
	amountCents: number; // one payment, in US cents
	every: { count: number; unit: "day" | "week" | "month" };
	monthlyCents: number; // what it costs in an average month
}

export type ParseCostsResult = { ok: true; costs: Cost[] } | { ok: false; errors: string[] };

// How often, at the END of the line:
//   "a day", "per day", "each day", "every day", "every 3 days", "for 3 days",
//   "in 2 weeks", "/day" (we turn "/" into " per "), "daily", "weekly", "monthly".
// A number is only read as "every N" when a word like every/per/for comes
// first, so "food 4 daily" is $4 daily, not "every 4 days".
const FREQUENCY =
	/\s+(?:(?:a|an|per|each|every|for|in)\s+(?:(\d+)\s+)?(day|week|month)s?|(daily|weekly|monthly))$/i;

// Average month = 365 / 12 = 30.42 days.
export function monthlyFromEvery(cents: number, count: number, unit: "day" | "week" | "month"): number {
	if (unit === "month") return Math.round(cents / count);
	const days = unit === "week" ? count * 7 : count;
	return Math.round((cents * 365) / (12 * days));
}

// Just the "how often" part, typed or from a button:
//   "1 day", "every day", "a week", "every 3 days", "daily", "monthly", "3 days"
export function parseEvery(text: string): Cost["every"] | null {
	const t = text.trim().toLowerCase().replace(/\s+/g, " ");
	const adverb = /^(daily|weekly|monthly)$/.exec(t);
	if (adverb) return { count: 1, unit: adverb[1] === "daily" ? "day" : (adverb[1]!.replace("ly", "") as "week" | "month") };
	const m = /^(?:(?:once )?(?:a|an|per|each|every|for|in) )?(\d+ )?(day|week|month)s?$/.exec(t);
	if (!m) return null;
	const count = m[1] ? Number(m[1]) : 1;
	if (count < 1 || count > 365) return null;
	return { count, unit: m[2] as "day" | "week" | "month" };
}

export function parseCostLine(text: string, rielPerDollar: number): { ok: true; cost: Cost } | { ok: false; error: string } {
	const line = text.trim().replace(/\s*\/\s*/g, " per ").replace(/\s+/g, " ");
	const match = FREQUENCY.exec(line);
	if (!match) {
		return { ok: false, error: `How often is "${line}"? Add for example: a day, a week, every 3 days, a month.` };
	}
	const [, countText, unitWord, adverb] = match;
	const unit = (adverb ? adverb.toLowerCase().replace("ly", "") : unitWord!.toLowerCase()).replace("dai", "day") as
		| "day"
		| "week"
		| "month";
	const count = countText ? Number(countText) : 1;
	if (count < 1 || count > 365) return { ok: false, error: `"${line}": the number of days/weeks must be 1 to 365.` };

	// The rest ("fuel 2.5") is read exactly like an expense line.
	const rest = parseLine(line.slice(0, match.index));
	if (!rest.ok) return { ok: false, error: rest.error };
	const amountCents = toUsdCents(rest.expense.amount, rest.expense.currency, rielPerDollar);
	return {
		ok: true,
		cost: {
			description: rest.expense.description,
			amountCents,
			every: { count, unit },
			monthlyCents: monthlyFromEvery(amountCents, count, unit),
		},
	};
}

// Several lines, all or nothing (same idea as parseMessage).
// Costs can be on separate lines OR separated by commas/semicolons:
//   "food 4 a day, internet 1 a week, fuel 2.5 every 3 days"
// A comma only separates when a word follows it, so "20,000r" stays one amount.
const COST_SEPARATOR = /\r?\n|[,;](?=\s*[^\d\s,;])|[,;]\s*$/;

export function parseCosts(text: string, rielPerDollar: number): ParseCostsResult {
	const lines = text
		.split(COST_SEPARATOR)
		.map((content, index) => ({ number: index + 1, content }))
		.filter((l) => l.content.trim() !== "");
	if (lines.length === 0) return { ok: false, errors: ["Send at least one cost, for example: food 4 a day"] };
	if (lines.length > 30) return { ok: false, errors: ["Please send at most 30 costs."] };

	const costs: Cost[] = [];
	const errors: string[] = [];
	for (const l of lines) {
		const r = parseCostLine(l.content, rielPerDollar);
		if (r.ok) costs.push(r.cost);
		else errors.push(lines.length === 1 ? r.error : `Cost ${l.number}: ${r.error}`);
	}
	return errors.length > 0 ? { ok: false, errors } : { ok: true, costs };
}

export interface Suggestion {
	costs: Cost[];
	totalMonthlyCents: number; // all regular costs in a month
	bufferCents: number; // +10% for things you didn't list
	freeCents: number; // salary − costs − buffer (can be negative)
	suggestedGoalCents: number; // 70% of the free money, rounded down to $5
	ruleGoalCents: number; // the common "save 20% of income" rule, rounded down to $5
	suggestedLimitCents: number; // (salary − suggested goal) per day, rounded down to $0.50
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
	const perDay = Math.floor(((salaryCents - suggestedGoalCents) * 12) / 365);
	const suggestedLimitCents = Math.max(50, floorTo(perDay, 50));
	return { costs, totalMonthlyCents, bufferCents, freeCents, suggestedGoalCents, ruleGoalCents, suggestedLimitCents };
}

// "a day", "a week", "every 3 days", "every 2 months".
export function everyLabel(every: Cost["every"]): string {
	return every.count === 1 ? `a ${every.unit}` : `every ${every.count} ${every.unit}s`;
}
