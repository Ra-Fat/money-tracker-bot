import { DEFAULT_RIEL_PER_DOLLAR } from "../config/constants";
import { CATEGORIES, CATEGORY_EMOJI, guessCategory, isCategory } from "../domain/categories";
import { addDays, periodFor } from "../domain/dates";
import { toUsdCents } from "../domain/money";
import { linesNeedingCurrency, maybeForgotRiel, parseAmount, parseLine } from "../domain/parse";
import { monthlyFromEvery, suggest, type Cost } from "../domain/suggest";
import { ordinal as ordinalIn, tr, trError, WEEKDAY_NAMES, type Lang } from "../i18n";
import { formatAmount } from "../lib/format-money";
import type { Failure } from "../lib/message";
import type { Category, Currency } from "../models";
import { categoryLabel, currencyRule, formatSuggestion, usd } from "../views/messages";

type CostPart = "daily" | "fuel" | "bills";
const NONE_WORDS = new Set(["none", "no", "nothing", "skip", "0", "គ្មាន", "ទេ", "រំលង"]);

function costsQuestion(step: Step, data: Data, L: Lang): Question {
	const part = (data.costPart ?? "daily") as CostPart;
	const buttons: [string, string][] = [];
	let text: string;
	if (part === "daily") {
		text = tr(L, "💡 3 quick questions.\n\n1/3 How much do you spend in a normal day on food, drinks and small things? For example: 4");
		if (step === "setup:costs") buttons.push([tr(L, "↩️ Never mind"), "back"]);
	} else if (part === "fuel") {
		text = tr(L, "2/3 How much do you spend on fuel in a week? For example: 6");
		buttons.push([tr(L, "No fuel costs"), "none"]);
	} else {
		text = tr(L, "3/3 How much do you pay each month for internet and phone together? For example: 5");
		buttons.push([tr(L, "Nothing"), "none"]);
	}
	if (step === "suggest:costs") buttons.push([tr(L, "Cancel"), "cancel"]);
	return { text, buttons };
}

function cost(description: string, amountCents: number, unit: Cost["every"]["unit"]): Cost {
	return { description, amountCents, every: { count: 1, unit }, monthlyCents: monthlyFromEvery(amountCents, 1, unit) };
}

function answerCosts(step: Step, data: Data, text: string, L: Lang): AnswerResult {
	const part = (data.costPart ?? "daily") as CostPart;
	const word = text.trim().toLowerCase();

	if (part === "daily" && word === "back" && step === "setup:costs") {
		return { ok: true, data: { salaryCents: data.salaryCents!, payday: data.payday! }, next: "setup:goal" };
	}
	let cents = 0;
	if (!(part !== "daily" && NONE_WORDS.has(word))) {
		const r = readCents(text, false, L);
		if (!r.ok) {
			return { ok: false, error: part === "daily" ? tr(L, "Please send an amount, for example: 4") : tr(L, "Please send an amount, for example: 5, or tap the button.") };
		}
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
		suggestionText: formatSuggestion(s, salaryCents, L),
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
	| "recurring:when"
	| "confirm:currency";

export type Data = Record<string, number | string>;

export interface Question {
	text: string;
	buttons?: [label: string, answer: string][];
}

export type AnswerResult =
	| { ok: true; data: Data; next: Step | null }
	| { ok: false; error: string };

const SKIP_WORDS = new Set(["skip", "no", "none", "0", "រំលង", "ទេ", "គ្មាន"]);
const SAME_WORDS = new Set(["same", "keep", "ដដែល"]);

function isWord(text: string, words: Set<string>): boolean {
	return words.has(text.trim().toLowerCase());
}

function readCents(text: string, allowZero: boolean, L: Lang): { ok: true; cents: number } | { ok: false; error: string } {
	const parsed = parseAmount(text, allowZero);
	if (!parsed.ok) return { ok: false, error: trError(L, parsed as Failure) };
	return { ok: true, cents: toUsdCents(parsed.amount, parsed.currency, DEFAULT_RIEL_PER_DOLLAR) };
}

function num(data: Data, key: string): number {
	return Number(data[key] ?? 0);
}

export function ordinal(n: number, L: Lang = "en"): string {
	return ordinalIn(n, L);
}

export function question(step: Step, data: Data, today: string, L: Lang = "en"): Question {
	switch (step) {
		case "setup:salary":
			return { text: tr(L, "Let's set up your money tracker (4 quick questions).\n\n1/4 What is your monthly salary? Example: 500") };
		case "setup:payday":
			return { text: tr(L, "2/4 Which day of the month do you get paid? Send a number from 1 to 31.") };
		case "setup:goal": {
			if (data.suggestionText) {
				const buttons: [string, string][] = [];
				const goal = num(data, "suggestedGoalCents");
				const rule = num(data, "ruleGoalCents");
				if (goal > 0) buttons.push([tr(L, "Save {0} (suggested)", usd(goal)), String(goal / 100)]);
				if (rule > 0 && rule !== goal && rule <= num(data, "freeCents")) buttons.push([tr(L, "Save {0} (20% rule)", usd(rule)), String(rule / 100)]);
				buttons.push([tr(L, "Skip (no savings goal)"), "skip"]);
				return {
					text: `${data.suggestionText}\n\n${tr(L, "3/4 How much do you want to save each month? Tap one, or type your own amount.")}`,
					buttons,
				};
			}
			return {
				text: tr(L, "3/4 How much do you want to save each month? Send an amount, or tap a button."),
				buttons: [
					[tr(L, "💡 Help me decide"), "suggest"],
					[tr(L, "Skip (no savings goal)"), "skip"],
				],
			};
		}
		case "setup:costs":
		case "suggest:costs":
			return costsQuestion(step, data, L);
		case "setup:limit": {
			const limit = num(data, "suggestedLimitCents");
			return limit > 0
				? {
					text: tr(L, "4/4 Last one: what is your daily spending limit? Tap the suggestion or type your own."),
					buttons: [[tr(L, "Use {0} a day (suggested)", usd(limit)), String(limit / 100)]],
				}
				: { text: tr(L, "4/4 Last one: what is your daily spending limit? Example: 10") };
		}
		case "setup:left": {
			const nextPayday = addDays(periodFor(today, num(data, "payday")).end, 1);
			return { text: tr(L, "5/5 Last one: how much money do you have left to spend until your next payday ({0})?", nextPayday) };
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
			buttons.push([tr(L, "Cancel"), "cancel"]);
			const hint = buttons.length > 1 ? tr(L, "Tap an amount, or type a new one.") : tr(L, "Type the amount.");
			const emoji = CATEGORY_EMOJI[data.category as Category];
			return { text: `${emoji} ${tr(L, "{0}: how much?", String(data.label))}\n${hint}\n\n${currencyRule(L)}`, buttons };
		}
		case "recurring:what":
			return {
				text: tr(L, "🔁 What do you pay regularly? Tap a category, or type a name (for example: internet, or internet 5)."),
				buttons: [...CATEGORIES.map((c): [string, string] => [`${CATEGORY_EMOJI[c]} ${categoryLabel(c, L)}`, `cat:${c}`]), [tr(L, "Cancel"), "cancel"]],
			};
		case "recurring:amount":
			return { text: tr(L, "How much do you pay for {0} each time? For example: 5 or 20000r", String(data.description)), buttons: [[tr(L, "Cancel"), "cancel"]] };
		case "recurring:when": {
			const amount = formatAmount(num(data, "amount"), data.currency as Currency);
			return {
				text: tr(L, "How often do you pay {0} for {1}? Tap one, or type a day of the month (1–31).", amount, String(data.description)),
				buttons: [
					[tr(L, "Every month, on the {0}", ordinalIn(num(data, "todayDay"), L)), "month"],
					[tr(L, "Every week, on {0}", WEEKDAY_NAMES[L][num(data, "todayWeekday")]!), "week"],
					[tr(L, "Cancel"), "cancel"],
				],
			};
		}
		case "confirm:currency": {
			const lines = linesNeedingCurrency(String(data.text));
			const buttons: [string, string][] = [];
			if (lines.length === 1) {
				const parsed = parseLine(String(lines[0]));
				const whole = parsed.ok ? parsed.expense.amount / 100 : 0;
				buttons.push([tr(L, "{0} (riel)", formatAmount(whole, "KHR")), "riel"], [tr(L, "{0} (dollars)", formatAmount(whole * 100, "USD")), "usd"]);
			} else {
				buttons.push([tr(L, "All riel (add r)"), "riel"], [tr(L, "All dollars"), "usd"]);
			}
			buttons.push([tr(L, "Cancel"), "cancel"]);
			return { text: `${tr(L, "🤔 Riel or dollars? You didn't add r or $:")}\n\n${lines.join("\n")}\n\n${tr(L, "Next time: add r for riel, like 8000r.")}`, buttons };
		}
		case "payday:salary":
			return {
				text: tr(L, "💰 Payday! A new month starts today.\n\nWhat is your salary this month? Send an amount, or tap Same."),
				buttons: [[tr(L, "Same ({0})", usd(num(data, "currentSalaryCents"))), "same"]],
			};
		case "payday:goal":
			return {
				text: tr(L, "How much do you want to save this month? Send an amount, or tap Same."),
				buttons: [
					[tr(L, "Same ({0})", usd(num(data, "currentGoalCents"))), "same"],
					[tr(L, "No saving this month"), "skip"],
				],
			};
	}
}

export function answer(step: Step, data: Data, text: string, L: Lang = "en"): AnswerResult {
	switch (step) {
		case "setup:salary": {
			const r = readCents(text, false, L);
			if (!r.ok) return r;
			return { ok: true, data: { ...data, salaryCents: r.cents }, next: "setup:payday" };
		}
		case "setup:payday": {
			const t = toAsciiDigits(text.trim());
			const day = Number(t);
			if (!/^\d{1,2}$/.test(t) || day < 1 || day > 31) {
				return { ok: false, error: tr(L, "Please send a day from 1 to 31, for example 25.") };
			}
			return { ok: true, data: { ...data, payday: day }, next: "setup:goal" };
		}
		case "setup:goal": {
			if (text.trim().toLowerCase() === "suggest") return { ok: true, data, next: "setup:costs" };
			const goal = readGoal(text, num(data, "salaryCents"), L);
			if (!goal.ok) return goal;
			return { ok: true, data: { ...data, savingsGoalCents: goal.cents }, next: "setup:limit" };
		}
		case "setup:costs":
		case "suggest:costs":
			return answerCosts(step, data, text, L);
		case "setup:limit": {
			const r = readCents(text, false, L);
			if (!r.ok) return r;
			return { ok: true, data: { ...data, dailyLimitCents: r.cents }, next: null };
		}
		case "setup:left": {
			const r = readCents(text, true, L);
			if (!r.ok) return r;
			return { ok: true, data: { ...data, leftCents: r.cents }, next: null };
		}
		case "confirm:currency": {
			const word = text.trim().toLowerCase();
			if (["riel", "r", "៛", "រៀល"].includes(word)) return { ok: true, data: { ...data, currency: "KHR" }, next: null };
			if (["usd", "$", "dollar", "dollars", "ដុល្លារ"].includes(word)) return { ok: true, data: { ...data, currency: "USD" }, next: null };
			return { ok: false, error: tr(L, "Tap Riel or Dollars, or Cancel.") };
		}
		case "quick:amount": {
			if (maybeForgotRiel(text)) {
				const line = parseLine(text);
				const typed = line.ok ? text.trim() : `${String(data.label)} ${text.trim()}`;
				return { ok: true, data: { text: typed, category: String(data.category) }, next: "confirm:currency" };
			}
			const line = parseLine(text);
			if (line.ok && !line.expense.isBig) {
				const e = line.expense;
				return { ok: true, data: { ...data, description: e.description, amount: e.amount, currency: e.currency }, next: null };
			}
			const amount = parseAmount(text);
			if (!amount.ok) return { ok: false, error: tr(L, "Please send an amount, for example 2 or 8000r, or tap Cancel.") };
			return { ok: true, data: { ...data, description: String(data.label), amount: amount.amount, currency: amount.currency }, next: null };
		}
		case "recurring:what": {
			const trimmed = text.trim();
			const picked = trimmed.startsWith("cat:") ? trimmed.slice(4) : "";
			if (isCategory(picked)) {
				return { ok: true, data: { ...data, category: picked, description: categoryLabel(picked, L) }, next: "recurring:amount" };
			}
			const line = parseLine(trimmed);
			if (line.ok) {
				const e = line.expense;
				return {
					ok: true,
					data: { ...data, description: e.description, category: guessCategory(e.description), amount: e.amount, currency: e.currency },
					next: "recurring:when",
				};
			}
			if (trimmed === "" || trimmed.length > 40 || /[\d០-៩]/.test(trimmed)) {
				return { ok: false, error: tr(L, "Please send a short name, for example: internet") };
			}
			return { ok: true, data: { ...data, description: trimmed, category: guessCategory(trimmed) }, next: "recurring:amount" };
		}
		case "recurring:amount": {
			const amount = parseAmount(text);
			if (!amount.ok) return { ok: false, error: tr(L, "Please send an amount, for example 5 or 20000r.") };
			return { ok: true, data: { ...data, amount: amount.amount, currency: amount.currency }, next: "recurring:when" };
		}
		case "recurring:when": {
			const word = toAsciiDigits(text.trim().toLowerCase());
			if (word === "month") return { ok: true, data: { ...data, every: "month", day: num(data, "todayDay") }, next: null };
			if (word === "week") return { ok: true, data: { ...data, every: "week", day: num(data, "todayWeekday") }, next: null };
			const day = Number(word);
			if (/^\d{1,2}$/.test(word) && day >= 1 && day <= 31) return { ok: true, data: { ...data, every: "month", day }, next: null };
			return { ok: false, error: tr(L, "Tap a button, or send a day of the month from 1 to 31.") };
		}
		case "payday:salary": {
			if (isWord(text, SAME_WORDS)) {
				return { ok: true, data: { ...data, salaryCents: num(data, "currentSalaryCents") }, next: "payday:goal" };
			}
			const r = readCents(text, false, L);
			if (!r.ok) return r;
			return { ok: true, data: { ...data, salaryCents: r.cents }, next: "payday:goal" };
		}
		case "payday:goal": {
			if (isWord(text, SAME_WORDS)) {
				const same = num(data, "currentGoalCents");
				if (same > num(data, "salaryCents")) {
					return { ok: false, error: tr(L, "Last month's goal ({0}) is more than this salary. Send a smaller amount.", usd(same)) };
				}
				return { ok: true, data: { ...data, savingsGoalCents: same }, next: null };
			}
			const goal = readGoal(text, num(data, "salaryCents"), L);
			if (!goal.ok) return goal;
			return { ok: true, data: { ...data, savingsGoalCents: goal.cents }, next: null };
		}
	}
}

function toAsciiDigits(text: string): string {
	return text.replace(/[០-៩]/g, (d) => String(d.charCodeAt(0) - 0x17e0));
}

function readGoal(text: string, salaryCents: number, L: Lang): { ok: true; cents: number } | { ok: false; error: string } {
	if (isWord(text, SKIP_WORDS)) return { ok: true, cents: 0 };
	const r = readCents(text, true, L);
	if (!r.ok) return r;
	if (r.cents > salaryCents) {
		return { ok: false, error: tr(L, "The savings goal can't be more than your salary ({0}).", usd(salaryCents)) };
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
		"confirm:currency",
	].includes(step);
}

export function isRecurringStep(step: string): boolean {
	return step.startsWith("recurring:");
}
