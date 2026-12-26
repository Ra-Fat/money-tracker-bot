// Questions the bot asks, and what it does with your answers.
//
// The bot is a "state machine": the database remembers which question it is
// waiting for (the step) and the answers so far (data). Each answer either
// moves to the next step or, on the last step, finishes.
//
// Pure functions: (step, data, your text) -> result. No database here, so every
// path is easy to test. bot.ts does the saving.

import { addDays, periodFor } from "./dates";
import { formatSuggestion, usd } from "./format";
import { DEFAULT_RIEL_PER_DOLLAR, toUsdCents } from "./money";
import { parseAmount } from "./parse";
import { everyLabel, monthlyFromEvery, parseCosts, parseEvery, suggest, type Cost } from "./suggest";

// "Help me decide" asks about your regular costs ONE AT A TIME, in three
// small questions per cost: what is it -> how much -> how often. The costs
// collected so far live in data.costs (a JSON list); data.costPart says which
// of the three questions we're on.
const MAX_COSTS = 15;
const QUICK_NAMES: [string, string][] = [
	["🍚 Food", "food"],
	["⛽ Fuel", "fuel"],
	["🌐 Internet", "internet"],
	["📱 Phone", "phone"],
];
const EVERY_BUTTONS: [string, string][] = [
	["Every day", "1 day"],
	["Every 2 days", "2 days"],
	["Every 3 days", "3 days"],
	["Every week", "1 week"],
	["Every month", "1 month"],
];

function costsOf(data: Data): Cost[] {
	return typeof data.costs === "string" ? (JSON.parse(data.costs) as Cost[]) : [];
}

function costsQuestion(step: Step, data: Data): Question {
	const costs = costsOf(data);
	const part = data.costPart ?? "name";
	const name = String(data.costName ?? "");
	if (part === "amount") {
		return { text: `How much do you pay for ${name} each time? For example: 4, 2.5 or 8000r` };
	}
	if (part === "every") {
		return { text: `How often do you pay ${usd(num(data, "costAmountCents"))} for ${name}? Tap one, or type for example "every 10 days".`, buttons: EVERY_BUTTONS };
	}
	// part === "name"
	const lines: string[] = [];
	if (costs.length === 0) {
		lines.push("💡 Let's list your regular costs, one at a time. I'll use them to suggest how much you can save.", "");
	} else {
		const total = costs.reduce((sum, c) => sum + c.monthlyCents, 0);
		lines.push(String(data.lastAdded ?? ""), `So far: ${usd(total)} a month for ${costs.length} cost${costs.length === 1 ? "" : "s"}.`, "");
	}
	lines.push(`Cost ${costs.length + 1}: what do you spend on regularly? Tap one or type a name.`);
	const used = new Set(costs.map((c) => c.description.toLowerCase()));
	const buttons = QUICK_NAMES.filter(([, value]) => !used.has(value));
	if (costs.length > 0) buttons.push(["✅ That's all", "done"]);
	else if (step === "setup:costs") buttons.push(["↩️ Never mind", "back"]);
	if (step === "suggest:costs") buttons.push(["Cancel", "cancel"]);
	return { text: lines.join("\n"), buttons };
}

function addCosts(data: Data, added: Cost[]): Data {
	const costs = [...costsOf(data), ...added];
	const last = added.map((c) => `✅ Added ${c.description}: ${usd(c.amountCents)} ${everyLabel(c.every)} ≈ ${usd(c.monthlyCents)} a month`).join("\n");
	const { costName: _n, costAmountCents: _a, ...rest } = data;
	return { ...rest, costs: JSON.stringify(costs), costPart: "name", lastAdded: last };
}

function answerCosts(step: Step, data: Data, text: string): AnswerResult {
	const rate = num(data, "rate") || DEFAULT_RIEL_PER_DOLLAR;
	const part = data.costPart ?? "name";
	const word = text.trim().toLowerCase();
	const costs = costsOf(data);

	if (part === "name") {
		if (word === "back" && step === "setup:costs" && costs.length === 0) {
			return { ok: true, data: { salaryCents: data.salaryCents!, payday: data.payday! }, next: "setup:goal" };
		}
		if (word === "done") {
			if (costs.length === 0) return { ok: false, error: "Add at least one cost first, for example tap 🍚 Food." };
			const salaryCents = num(data, "salaryCents");
			const s = suggest(salaryCents, costs);
			const withSuggestion: Data = {
				salaryCents,
				...(data.payday !== undefined ? { payday: data.payday } : {}),
				...(data.rate !== undefined ? { rate: data.rate } : {}),
				suggestionText: formatSuggestion(s, salaryCents),
				suggestedGoalCents: s.suggestedGoalCents,
				ruleGoalCents: s.ruleGoalCents,
				suggestedLimitCents: s.suggestedLimitCents,
				freeCents: s.freeCents,
			};
			// In setup, go back to the savings question (now showing the suggestion).
			// From /suggest, we're done: bot.ts shows it with "Use these" buttons.
			return { ok: true, data: withSuggestion, next: step === "setup:costs" ? "setup:goal" : null };
		}
		if (costs.length >= MAX_COSTS) return { ok: false, error: `That's ${MAX_COSTS} costs, the most I take. Tap ✅ That's all.` };
		// Shortcut: a whole cost typed at once ("fuel 2.5 every 3 days"), or several.
		if (/\d/.test(text)) {
			const parsed = parseCosts(text, rate);
			if (parsed.ok) return { ok: true, data: addCosts(data, parsed.costs.slice(0, MAX_COSTS - costs.length)), next: step };
		}
		const name = text.trim().replace(/\s+/g, " ");
		if (name.length === 0 || name.length > 40 || /^\d/.test(name)) {
			return { ok: false, error: "Please type a short name for the cost, for example: food" };
		}
		return { ok: true, data: { ...data, costName: name, costPart: "amount" }, next: step };
	}

	if (part === "amount") {
		const parsed = parseAmount(text, false);
		if (!parsed.ok) return { ok: false, error: "Please send just the amount, for example: 4, 2.5 or 8000r" };
		const cents = toUsdCents(parsed.amount, parsed.currency, rate);
		if (cents <= 0) return { ok: false, error: "That's less than one cent. Please send a bigger amount." };
		return { ok: true, data: { ...data, costAmountCents: cents, costPart: "every" }, next: step };
	}

	// part === "every"
	const every = parseEvery(text);
	if (!every) return { ok: false, error: 'How often? Tap a button, or type for example "every 10 days" or "every 2 weeks".' };
	const amountCents = num(data, "costAmountCents");
	const cost: Cost = {
		description: String(data.costName),
		amountCents,
		every,
		monthlyCents: monthlyFromEvery(amountCents, every.count, every.unit),
	};
	return { ok: true, data: addCosts(data, [cost]), next: step };
}

export type Step =
	| "setup:salary"
	| "setup:payday"
	| "setup:goal"
	| "setup:costs"
	| "setup:limit"
	| "setup:left"
	| "payday:salary"
	| "payday:goal"
	| "suggest:costs";

export type Data = Record<string, number | string>;

export interface Question {
	text: string;
	// Optional buttons under the question: [label, answer it stands for].
	buttons?: [label: string, answer: string][];
}

export type AnswerResult =
	| { ok: true; data: Data; next: Step | null } // next = null: finished
	| { ok: false; error: string }; // stay on this step, show the error

// Words that mean "no savings goal" / "keep last month's value".
const SKIP_WORDS = new Set(["skip", "no", "none", "0"]);
const SAME_WORDS = new Set(["same", "keep"]);

function isWord(text: string, words: Set<string>): boolean {
	return words.has(text.trim().toLowerCase());
}

// An amount answer converted to US cents (riel at the starting rate).
function readCents(text: string, allowZero: boolean): { ok: true; cents: number } | { ok: false; error: string } {
	const parsed = parseAmount(text, allowZero);
	if (!parsed.ok) return parsed;
	return { ok: true, cents: toUsdCents(parsed.amount, parsed.currency, DEFAULT_RIEL_PER_DOLLAR) };
}

function num(data: Data, key: string): number {
	return Number(data[key] ?? 0);
}

// "25" -> "25th", "1" -> "1st", "22" -> "22nd".
export function ordinal(n: number): string {
	const teen = n % 100 >= 11 && n % 100 <= 13;
	const suffix = teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
	return `${n}${suffix}`;
}

// ------------------------------------------------------------------ questions

export function question(step: Step, data: Data, today: string): Question {
	switch (step) {
		case "setup:salary":
			return { text: "Let's set up your money tracker (5 quick questions).\n\n1/5 What is your monthly salary? Example: 500" };
		case "setup:payday":
			return { text: "2/5 Which day of the month do you get paid? Send a number from 1 to 31." };
		case "setup:goal": {
			// After "Help me decide", the question shows the suggestion and offers it.
			if (data.suggestionText) {
				const buttons: [string, string][] = [];
				const goal = num(data, "suggestedGoalCents");
				const rule = num(data, "ruleGoalCents");
				if (goal > 0) buttons.push([`Save ${usd(goal)} (suggested)`, String(goal / 100)]);
				if (rule > 0 && rule !== goal && rule <= num(data, "freeCents")) buttons.push([`Save ${usd(rule)} (20% rule)`, String(rule / 100)]);
				buttons.push(["Skip (no savings goal)", "skip"]);
				return {
					text: `${data.suggestionText}\n\n3/5 How much do you want to save each month? Tap one, or type your own amount.`,
					buttons,
				};
			}
			return {
				text: "3/5 How much do you want to save each month? Send an amount, or tap a button.",
				buttons: [
					["💡 Help me decide", "suggest"],
					["Skip (no savings goal)", "skip"],
				],
			};
		}
		case "setup:costs":
		case "suggest:costs":
			return costsQuestion(step, data);
		case "setup:limit": {
			const limit = num(data, "suggestedLimitCents");
			return limit > 0
				? { text: "4/5 What is your daily spending limit? Tap the suggestion or type your own.", buttons: [[`Use ${usd(limit)} a day (suggested)`, String(limit / 100)]] }
				: { text: "4/5 What is your daily spending limit? Example: 10" };
		}
		case "setup:left": {
			const nextPayday = addDays(periodFor(today, num(data, "payday")).end, 1);
			return {
				text: `5/5 Last one: how much money do you have left to spend until your next payday (${nextPayday})?`,
			};
		}
		case "payday:salary":
			return {
				text: `💰 Payday! A new month starts today.\n\nWhat is your salary this month? Send an amount, or tap Same.`,
				buttons: [[`Same (${usd(num(data, "currentSalaryCents"))})`, "same"]],
			};
		case "payday:goal":
			return {
				text: "How much do you want to save this month? Send an amount, or tap Same.",
				buttons: [
					[`Same (${usd(num(data, "currentGoalCents"))})`, "same"],
					["No saving this month", "skip"],
				],
			};
	}
}

// -------------------------------------------------------------------- answers

export function answer(step: Step, data: Data, text: string): AnswerResult {
	switch (step) {
		case "setup:salary": {
			const r = readCents(text, false);
			if (!r.ok) return r;
			return { ok: true, data: { ...data, salaryCents: r.cents }, next: "setup:payday" };
		}
		case "setup:payday": {
			const day = Number(text.trim());
			if (!/^\d{1,2}$/.test(text.trim()) || day < 1 || day > 31) {
				return { ok: false, error: "Please send a day from 1 to 31, for example 25." };
			}
			return { ok: true, data: { ...data, payday: day }, next: "setup:goal" };
		}
		case "setup:goal": {
			if (text.trim().toLowerCase() === "suggest") return { ok: true, data, next: "setup:costs" };
			const goal = readGoal(text, num(data, "salaryCents"));
			if (!goal.ok) return goal;
			return { ok: true, data: { ...data, savingsGoalCents: goal.cents }, next: "setup:limit" };
		}
		case "setup:costs":
		case "suggest:costs":
			return answerCosts(step, data, text);
		case "setup:limit": {
			const r = readCents(text, false);
			if (!r.ok) return r;
			return { ok: true, data: { ...data, dailyLimitCents: r.cents }, next: "setup:left" };
		}
		case "setup:left": {
			const r = readCents(text, true);
			if (!r.ok) return r;
			return { ok: true, data: { ...data, leftCents: r.cents }, next: null };
		}
		case "payday:salary": {
			if (isWord(text, SAME_WORDS)) {
				return { ok: true, data: { ...data, salaryCents: num(data, "currentSalaryCents") }, next: "payday:goal" };
			}
			const r = readCents(text, false);
			if (!r.ok) return r;
			return { ok: true, data: { ...data, salaryCents: r.cents }, next: "payday:goal" };
		}
		case "payday:goal": {
			if (isWord(text, SAME_WORDS)) {
				const same = num(data, "currentGoalCents");
				if (same > num(data, "salaryCents")) {
					return { ok: false, error: `Last month's goal (${usd(same)}) is more than this salary. Send a smaller amount.` };
				}
				return { ok: true, data: { ...data, savingsGoalCents: same }, next: null };
			}
			const goal = readGoal(text, num(data, "salaryCents"));
			if (!goal.ok) return goal;
			return { ok: true, data: { ...data, savingsGoalCents: goal.cents }, next: null };
		}
	}
}

// A savings goal: "skip"/"0" = none; otherwise an amount no bigger than the salary.
function readGoal(text: string, salaryCents: number): { ok: true; cents: number } | { ok: false; error: string } {
	if (isWord(text, SKIP_WORDS)) return { ok: true, cents: 0 };
	const r = readCents(text, true);
	if (!r.ok) return r;
	if (r.cents > salaryCents) {
		return { ok: false, error: `The savings goal can't be more than your salary (${usd(salaryCents)}).` };
	}
	return r;
}

// Is this text a possible answer at all? Used during the payday questions,
// where any other text (like "lunch 3") is treated as an expense instead.
export function looksLikeAnswer(text: string): boolean {
	return isWord(text, SKIP_WORDS) || isWord(text, SAME_WORDS) || parseAmount(text, true).ok;
}

export function isSetupStep(step: string): step is Step {
	return step.startsWith("setup:");
}

export function isStep(step: string): step is Step {
	return [
		"setup:salary",
		"setup:payday",
		"setup:goal",
		"setup:costs",
		"setup:limit",
		"setup:left",
		"payday:salary",
		"payday:goal",
		"suggest:costs",
	].includes(step);
}
