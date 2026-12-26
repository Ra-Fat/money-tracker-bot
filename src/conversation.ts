// Questions the bot asks, and what it does with your answers.
//
// The bot is a "state machine": the database remembers which question it is
// waiting for (the step) and the answers so far (data). Each answer either
// moves to the next step or, on the last step, finishes.
//
// Pure functions: (step, data, your text) -> result. No database here, so every
// path is easy to test. bot.ts does the saving.

import { addDays, periodFor } from "./dates";
import { formatErrors, formatSuggestion, usd } from "./format";
import { DEFAULT_RIEL_PER_DOLLAR, toUsdCents } from "./money";
import { parseAmount } from "./parse";
import { parseCosts, suggest } from "./suggest";

// The question that asks for your regular costs (setup and /suggest).
const COSTS_QUESTION = [
	"Tell me your regular costs and how often you pay them, one per line. For example:",
	"",
	"food 4 a day",
	"internet 1 a week",
	"fuel 2.5 every 3 days",
	"phone 20,000r a month",
	"",
	"Send them all in one message.",
].join("\n");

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
			return { text: COSTS_QUESTION };
		case "suggest:costs":
			return { text: COSTS_QUESTION, buttons: [["Cancel", "cancel"]] };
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
		case "suggest:costs": {
			const parsed = parseCosts(text, num(data, "rate") || DEFAULT_RIEL_PER_DOLLAR);
			if (!parsed.ok) return { ok: false, error: formatErrors(parsed.errors).replace(/^❌ /, "") };
			const salaryCents = num(data, "salaryCents");
			const s = suggest(salaryCents, parsed.costs);
			const withSuggestion: Data = {
				...data,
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
