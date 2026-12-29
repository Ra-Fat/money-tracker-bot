import { DEFAULT_RIEL_PER_DOLLAR } from "../config/constants";
import { addDays, periodFor } from "../domain/dates";
import { toUsdCents } from "../domain/money";
import { CATEGORIES, CATEGORY_EMOJI, CATEGORY_LABEL_EN, guessCategory, isCategory } from "../domain/categories";
import { WEEKDAYS } from "../domain/recurring";
import { parseAmount, parseLine } from "../domain/parse";
import { formatAmount } from "../lib/format-money";
import type { Currency } from "../models";
import { monthlyFromEvery, suggest, type Cost } from "../domain/suggest";
import { formatSuggestion, usd } from "../views/messages";

type CostPart = "daily" | "fuel" | "bills";
const NONE_WORDS = new Set(["none", "no", "nothing", "skip", "0"]);

function costsQuestion(step: Step, data: Data): Question {
	const part = (data.costPart ?? "daily") as CostPart;
	const buttons: [string, string][] = [];
	let text: string;
	if (part === "daily") {
		text = "💡 3 quick questions.\n\n1/3 How much do you spend in a normal day on food, drinks and small things? For example: 4";
		if (step === "setup:costs") buttons.push(["↩️ Never mind", "back"]);
	} else if (part === "fuel") {
		text = "2/3 How much do you spend on fuel in a week? For example: 6";
		buttons.push(["No fuel costs", "none"]);
	} else {
		text = "3/3 How much do you pay each month for internet and phone together? For example: 5";
		buttons.push(["Nothing", "none"]);
	}
	if (step === "suggest:costs") buttons.push(["Cancel", "cancel"]);
	return { text, buttons };
}

function cost(description: string, amountCents: number, unit: Cost["every"]["unit"]): Cost {
	return { description, amountCents, every: { count: 1, unit }, monthlyCents: monthlyFromEvery(amountCents, 1, unit) };
}

function answerCosts(step: Step, data: Data, text: string): AnswerResult {
	const part = (data.costPart ?? "daily") as CostPart;
	const word = text.trim().toLowerCase();

	if (part === "daily" && word === "back" && step === "setup:costs") {
		return { ok: true, data: { salaryCents: data.salaryCents!, payday: data.payday! }, next: "setup:goal" };
	}
	let cents = 0;
	if (!(part !== "daily" && NONE_WORDS.has(word))) {
		const r = readCents(text, false);
		if (!r.ok) return { ok: false, error: part === "daily" ? "Please send an amount, for example: 4" : "Please send an amount, for example: 5, or tap the button." };
		cents = r.cents;
	}
	if (part === "daily") return { ok: true, data: { ...data, dailyCents: cents, costPart: "fuel" }, next: step };
	if (part === "fuel") return { ok: true, data: { ...data, fuelCents: cents, costPart: "bills" }, next: step };

	const costs = [cost("food & daily things", num(data, "dailyCents"), "day")];
	if (num(data, "fuelCents") > 0) costs.push(cost("fuel", num(data, "fuelCents"), "week"));
	if (cents > 0) costs.push(cost("internet & phone", cents, "month"));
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

	return { ok: true, data: withSuggestion, next: step === "setup:costs" ? "setup:goal" : null };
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
	| "suggest:costs"
	| "quick:amount"
	| "recurring:what"
	| "recurring:amount"
	| "recurring:when";

export type Data = Record<string, number | string>;

export interface Question {
	text: string;

	buttons?: [label: string, answer: string][];
}

export type AnswerResult =
	| { ok: true; data: Data; next: Step | null }
	| { ok: false; error: string };

const SKIP_WORDS = new Set(["skip", "no", "none", "0"]);
const SAME_WORDS = new Set(["same", "keep"]);

function isWord(text: string, words: Set<string>): boolean {
	return words.has(text.trim().toLowerCase());
}

function readCents(text: string, allowZero: boolean): { ok: true; cents: number } | { ok: false; error: string } {
	const parsed = parseAmount(text, allowZero);
	if (!parsed.ok) return parsed;
	return { ok: true, cents: toUsdCents(parsed.amount, parsed.currency, DEFAULT_RIEL_PER_DOLLAR) };
}

function num(data: Data, key: string): number {
	return Number(data[key] ?? 0);
}

export function ordinal(n: number): string {
	const teen = n % 100 >= 11 && n % 100 <= 13;
	const suffix = teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
	return `${n}${suffix}`;
}

export function question(step: Step, data: Data, today: string): Question {
	switch (step) {
		case "setup:salary":
			return { text: "Let's set up your money tracker (4 quick questions).\n\n1/4 What is your monthly salary? Example: 500" };
		case "setup:payday":
			return { text: "2/4 Which day of the month do you get paid? Send a number from 1 to 31." };
		case "setup:goal": {
			if (data.suggestionText) {
				const buttons: [string, string][] = [];
				const goal = num(data, "suggestedGoalCents");
				const rule = num(data, "ruleGoalCents");
				if (goal > 0) buttons.push([`Save ${usd(goal)} (suggested)`, String(goal / 100)]);
				if (rule > 0 && rule !== goal && rule <= num(data, "freeCents")) buttons.push([`Save ${usd(rule)} (20% rule)`, String(rule / 100)]);
				buttons.push(["Skip (no savings goal)", "skip"]);
				return {
					text: `${data.suggestionText}\n\n3/4 How much do you want to save each month? Tap one, or type your own amount.`,
					buttons,
				};
			}
			return {
				text: "3/4 How much do you want to save each month? Send an amount, or tap a button.",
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
				? { text: "4/4 Last one: what is your daily spending limit? Tap the suggestion or type your own.", buttons: [[`Use ${usd(limit)} a day (suggested)`, String(limit / 100)]] }
				: { text: "4/4 Last one: what is your daily spending limit? Example: 10" };
		}

		case "setup:left": {
			const nextPayday = addDays(periodFor(today, num(data, "payday")).end, 1);
			return {
				text: `5/5 Last one: how much money do you have left to spend until your next payday (${nextPayday})?`,
			};
		}
		case "quick:amount": {
			const buttons: [string, string][] = String(data.amounts ?? "")
				.split("|")
				.filter((a) => a !== "")
				.map((a) => {
					const [amount, currency] = a.split(":") as [string, Currency];
					const n = Number(amount);
					return [formatAmount(n, currency), currency === "KHR" ? `${n}r` : String(n / 100)];
				});
			buttons.push(["Cancel", "cancel"]);
			const hint = buttons.length > 1 ? "Tap an amount, or type a new one." : "Type the amount, for example 2 or 8000r.";
			return { text: `${CATEGORY_EMOJI[data.category as keyof typeof CATEGORY_EMOJI]} ${data.label}: how much?
${hint} You can add a name too: noodles 8000r`, buttons };
		}
		case "recurring:what":
			return {
				text: "🔁 What do you pay regularly? Tap a category, or type a name (for example: internet, or internet 5).",
				buttons: [...CATEGORIES.map((c): [string, string] => [`${CATEGORY_EMOJI[c]} ${CATEGORY_LABEL_EN[c]}`, `cat:${c}`]), ["Cancel", "cancel"]],
			};
		case "recurring:amount":
			return { text: `How much do you pay for ${data.description} each time? For example: 5 or 20000r`, buttons: [["Cancel", "cancel"]] };
		case "recurring:when": {
			const amount = formatAmount(num(data, "amount"), data.currency as Currency);
			return {
				text: `How often do you pay ${amount} for ${data.description}? Tap one, or type a day of the month (1–31).`,
				buttons: [
					[`Every month, on the ${ordinal(num(data, "todayDay"))}`, "month"],
					[`Every week, on ${WEEKDAYS[num(data, "todayWeekday")]}`, "week"],
					["Cancel", "cancel"],
				],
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
			return { ok: true, data: { ...data, dailyLimitCents: r.cents }, next: null };
		}
		case "setup:left": {
			const r = readCents(text, true);
			if (!r.ok) return r;
			return { ok: true, data: { ...data, leftCents: r.cents }, next: null };
		}
		case "quick:amount": {
			const line = parseLine(text);
			if (line.ok && !line.expense.isBig) {
				const e = line.expense;
				return { ok: true, data: { ...data, description: e.description, amount: e.amount, currency: e.currency }, next: null };
			}
			const amount = parseAmount(text);
			if (!amount.ok) return { ok: false, error: "Please send an amount, for example 2 or 8000r, or tap Cancel." };
			return { ok: true, data: { ...data, description: String(data.label), amount: amount.amount, currency: amount.currency }, next: null };
		}
		case "recurring:what": {
			const trimmed = text.trim();
			const picked = trimmed.startsWith("cat:") ? trimmed.slice(4) : "";
			if (isCategory(picked)) {
				return { ok: true, data: { ...data, category: picked, description: CATEGORY_LABEL_EN[picked] }, next: "recurring:amount" };
			}
			const line = parseLine(trimmed);
			if (line.ok) {
				const e = line.expense;
				return { ok: true, data: { ...data, description: e.description, category: guessCategory(e.description), amount: e.amount, currency: e.currency }, next: "recurring:when" };
			}
			if (trimmed === "" || trimmed.length > 40 || /\d/.test(trimmed)) {
				return { ok: false, error: "Please send a short name, for example: internet" };
			}
			return { ok: true, data: { ...data, description: trimmed, category: guessCategory(trimmed) }, next: "recurring:amount" };
		}
		case "recurring:amount": {
			const amount = parseAmount(text);
			if (!amount.ok) return { ok: false, error: "Please send an amount, for example 5 or 20000r." };
			return { ok: true, data: { ...data, amount: amount.amount, currency: amount.currency }, next: "recurring:when" };
		}
		case "recurring:when": {
			const word = text.trim().toLowerCase();
			if (word === "month") return { ok: true, data: { ...data, every: "month", day: num(data, "todayDay") }, next: null };
			if (word === "week") return { ok: true, data: { ...data, every: "week", day: num(data, "todayWeekday") }, next: null };
			const day = Number(word);
			if (/^\d{1,2}$/.test(word) && day >= 1 && day <= 31) return { ok: true, data: { ...data, every: "month", day }, next: null };
			return { ok: false, error: "Tap a button, or send a day of the month from 1 to 31." };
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

function readGoal(text: string, salaryCents: number): { ok: true; cents: number } | { ok: false; error: string } {
	if (isWord(text, SKIP_WORDS)) return { ok: true, cents: 0 };
	const r = readCents(text, true);
	if (!r.ok) return r;
	if (r.cents > salaryCents) {
		return { ok: false, error: `The savings goal can't be more than your salary (${usd(salaryCents)}).` };
	}
	return r;
}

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
		"quick:amount",
		"recurring:what",
		"recurring:amount",
		"recurring:when",
	].includes(step);
}

export function isRecurringStep(step: string): boolean {
	return step.startsWith("recurring:");
}
