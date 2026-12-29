import { CATEGORY_EMOJI } from "../domain/categories";
import { daysBetween } from "../domain/dates";
import { LEVEL_EMOJI } from "../domain/money";
import { nextDueAfter } from "../domain/recurring";
import type { Suggestion } from "../domain/suggest";
import { ordinal, plural, prettyDate, tr, WEEKDAY_NAMES, type Lang } from "../i18n";
import { formatAmount, usd } from "../lib/format-money";
import type { Category, Expense, NewExpense, Recurring } from "../models";
import type { Snapshot } from "../services/ledger.service";

export { formatAmount, prettyDate, usd };

const CATEGORY_NAMES: Record<Category, string> = {
	food: "Food",
	drinks: "Drinks",
	transport: "Transport",
	shopping: "Shopping",
	bills: "Bills",
	other: "Other",
};

export function categoryLabel(c: Category, L: Lang = "en"): string {
	return tr(L, CATEGORY_NAMES[c]);
}

export function formatExpenseLine(
	e: Pick<NewExpense, "description" | "originalAmount" | "currency" | "usdCents" | "isBig" | "category">,
	L: Lang = "en",
): string {
	const original = formatAmount(e.originalAmount, e.currency);
	const converted = e.currency === "KHR" ? ` (${usd(e.usdCents)})` : "";
	return `${CATEGORY_EMOJI[e.category]} ${e.description} — ${original}${converted}${e.isBig ? tr(L, " (big)") : ""}`;
}

export function formatStatus(s: Snapshot, L: Lang = "en"): string {
	const lines: string[] = [];
	const left = s.dailyLimitCents - s.dailySpentCents;
	const todayLeft = left >= 0 ? tr(L, "{0} left today", usd(left)) : tr(L, "{0} over today's limit", usd(-left));
	lines.push(`${LEVEL_EMOJI[s.level]} ${tr(L, "Today: {0} of {1}", usd(s.dailySpentCents), usd(s.dailyLimitCents))} · ${todayLeft}`);
	if (s.bigSpentCents > 0) lines.push(tr(L, "Big today: {0} (month only)", usd(s.bigSpentCents)));
	const days = tr(L, "{0} left", plural(s.daysLeft, "day", L));
	if (s.numbers.overByCents > 0) {
		lines.push(`${tr(L, "This month: {0} over your money to spend", usd(s.numbers.overByCents))} · ${days}`);
		lines.push(tr(L, "⚠️ Going over is OK, but it comes out of your savings (now {0}).", usd(s.numbers.savedCents)));
	} else {
		lines.push(`${tr(L, "This month: {0} left to spend", usd(s.numbers.leftToSpendCents))} · ${days}`);
	}
	return lines.join("\n");
}

export function formatSavedReply(expenses: NewExpense[], s: Snapshot, L: Lang = "en"): string {
	return [tr(L, "✅ Saved"), ...expenses.map((e) => formatExpenseLine(e, L)), "", formatStatus(s, L)].join("\n");
}

export function formatRecurringLogged(expenses: NewExpense[], s: Snapshot, L: Lang = "en"): string {
	return [tr(L, "🔁 Paid today, logged for you:"), ...expenses.map((e) => formatExpenseLine(e, L)), "", formatStatus(s, L)].join("\n");
}

export function everyText(r: Pick<Recurring, "every" | "day">, L: Lang = "en"): string {
	return r.every === "week" ? tr(L, "every {0}", WEEKDAY_NAMES[L][r.day]!) : tr(L, "every month on the {0}", ordinal(r.day, L));
}

export function formatRecurringLine(r: Recurring, L: Lang = "en"): string {
	return `${CATEGORY_EMOJI[r.category]} ${r.description} — ${formatAmount(r.amount, r.currency)}, ${everyText(r, L)}`;
}

export function formatRecurringList(list: Recurring[], L: Lang = "en"): string {
	if (list.length === 0) {
		return [
			tr(L, "🔁 Regular costs"),
			"",
			tr(L, "You have none yet. Add things you pay again and again, like internet or a phone plan, and I'll log them for you automatically on the day you pay."),
		].join("\n");
	}
	return [
		tr(L, "🔁 Regular costs, logged for you automatically at 7:00 AM:"),
		"",
		...list.map((r) => formatRecurringLine(r, L)),
		"",
		tr(L, "They count for the month, not your daily limit. Tap 🗑 to remove one."),
	].join("\n");
}

export function formatRecurringAdded(r: Recurring, today: string, L: Lang = "en"): string {
	return [
		tr(L, "✅ Added: {0}", formatRecurringLine(r, L)),
		tr(L, "The first one will be logged on {0}.", prettyDate(nextDueAfter(r, today), L)),
		tr(L, "If you already paid today, log it as usual."),
	].join("\n");
}

export function formatUndone(count: number, s: Snapshot, L: Lang = "en"): string {
	return [tr(L, "↩️ Undone: removed {0}.", plural(count, "expense", L)), "", formatStatus(s, L)].join("\n");
}

export function formatErrors(errors: string[], L: Lang = "en"): string {
	const list = errors.map((e) => `❌ ${e}`).join("\n");
	if (errors.length === 1) return list;
	return `${list}\n\n${tr(L, "Nothing was saved. Fix the lines and send the whole message again.")}`;
}

export function helpText(L: Lang = "en"): string {
	return [
		tr(L, "Tap a category button below, then tap or type the amount. That's it!"),
		"",
		tr(L, "Or type what you spend, one per line:"),
		"",
		tr(L, "lunch 8000r   → riel (add r)"),
		tr(L, "coffee 1.5    → dollars (just the number)"),
		tr(L, "big shoes 25  → a rare, larger cost (counts for the month, not the daily limit)"),
		"",
		tr(L, "You can send several lines in one message, and tap Undo if you made a mistake."),
		"",
		tr(L, "/today — today's expenses"),
		tr(L, "/month — this month so far"),
		tr(L, "/bill — this month's bill as a PDF (/bill last for last month)"),
		tr(L, "/recurring — costs you pay regularly (internet, phone…), logged automatically"),
		tr(L, "/help — show this message and the category buttons"),
		"/language — ភាសាខ្មែរ / English",
		tr(L, "/salary 600 — change your salary"),
		tr(L, "/save 100 — change your savings goal (0 = none)"),
		tr(L, "/limit 12 — change your daily limit"),
		tr(L, "/rate 4100 — change the riel rate"),
		tr(L, "/suggest — suggest a savings goal and daily limit from your costs"),
		tr(L, "/cancel — stop answering a question"),
		tr(L, "/clear — delete today's, this month's or all expenses"),
		tr(L, "/export — download all your expenses as a spreadsheet (CSV)"),
		tr(L, "/setup — answer the setup questions again"),
		tr(L, "/privacy — what is stored and how to delete it"),
	].join("\n");
}

export const HELP_TEXT = helpText("en");

export function currencyRule(L: Lang = "en"): string {
	return [
		tr(L, "💵 Dollars: just the number → 2 or 1.5"),
		tr(L, "🇰🇭 Riel: add r at the end → 8000r"),
	].join("\n");
}

export function startText(L: Lang = "en"): string {
	return [
		tr(L, "👇 Tap a category below, then tap or type the amount."),
		tr(L, "Or just type it, for example: lunch 8000r"),
		"",
		currencyRule(L),
		"",
		tr(L, "All commands: tap Menu, or send /help."),
	].join("\n");
}

export function privacyText(L: Lang = "en"): string {
	return [
		tr(L, "🔒 Privacy"),
		tr(L, "I store only what you send me: your setup answers and your expenses, linked to your Telegram account number. Other users can never see them."),
		tr(L, "/export downloads everything I have about you. /clear → Everything deletes all of it, right away."),
	].join("\n\n");
}

export const PRIVACY_TEXT = privacyText("en");

export function slowDownText(L: Lang = "en"): string {
	return tr(L, "⏳ That's a lot of messages at once. Please wait a minute and try again.");
}

export const SLOW_DOWN_TEXT = slowDownText("en");

export function formatToday(expenses: Expense[], s: Snapshot, L: Lang = "en"): string {
	const list = expenses.length > 0 ? expenses.map((e) => formatExpenseLine(e, L)) : [tr(L, "Nothing logged today yet.")];
	return [tr(L, "📅 Today, {0}", prettyDate(s.date, L)), ...list, "", formatStatus(s, L)].join("\n");
}

export function formatMonth(s: Snapshot, byCategory: { category: Category; cents: number }[] = [], L: Lang = "en"): string {
	const { month, numbers } = s;
	const totalDays = daysBetween(month.periodStart, month.periodEnd);
	const dayNumber = totalDays - s.daysLeft + 1;
	const lines = [
		tr(L, "📆 This month: {0} – {1}", prettyDate(month.periodStart, L), prettyDate(month.periodEnd, L)),
		`${tr(L, "Day {0} of {1}", dayNumber, totalDays)} · ${tr(L, "{0} left", plural(s.daysLeft, "day", L))}`,
		"",
		`${tr(L, "Budget: {0}", usd(month.budgetCents))}${month.isFirst ? tr(L, " (money you had left)") : tr(L, " (salary)")}`,
		tr(L, "Savings goal: {0}", usd(month.savingsGoalCents)),
		tr(L, "Money to spend: {0}", usd(numbers.spendableCents)),
		"",
		tr(L, "Spent: {0}", usd(s.monthSpentCents)),
		tr(L, "  • daily: {0}", usd(s.monthSpentCents - s.monthBigCents)),
		tr(L, "  • big: {0}", usd(s.monthBigCents)),
	];
	if (byCategory.length > 0) {
		lines.push("", tr(L, "By category:"));
		for (const c of byCategory) {
			const share = s.monthSpentCents > 0 ? Math.round((c.cents / s.monthSpentCents) * 100) : 0;
			lines.push(`${CATEGORY_EMOJI[c.category]} ${categoryLabel(c.category, L)}: ${usd(c.cents)} (${share}%)`);
		}
		lines.push("");
	}
	if (numbers.overByCents > 0) {
		lines.push(tr(L, "⚠️ {0} over your money to spend. It comes out of your savings.", usd(numbers.overByCents)));
	} else {
		const perDay = Math.floor(numbers.leftToSpendCents / s.daysLeft);
		lines.push(tr(L, "Left to spend: {0} · about {1} a day", usd(numbers.leftToSpendCents), usd(perDay)));
	}
	const goal = month.savingsGoalCents > 0 ? (numbers.goalMet ? tr(L, " ✅ on track for your goal") : tr(L, " ⚠️ below your goal")) : "";
	lines.push(`${tr(L, "Saved so far: {0}", usd(numbers.savedCents))}${goal}`);
	return lines.join("\n");
}

export function reminderText(L: Lang = "en"): string {
	return tr(L, "📝 Nothing logged today yet. Did you spend anything?\nSend it now, or tap the button if you spent nothing.");
}

export const REMINDER_TEXT = reminderText("en");

export interface NightlyInput {
	snapshot: Snapshot;
	streak: number;
	totalSavedCents?: number;
}

export function formatNightly({ snapshot: s, streak, totalSavedCents }: NightlyInput, L: Lang = "en"): string {
	const { month, numbers } = s;
	const lines = [
		tr(L, "🌙 Day summary, {0}", prettyDate(s.date, L)),
		`${LEVEL_EMOJI[s.level]} ${tr(L, "Spent today: {0} of {1}", usd(s.dailySpentCents), usd(s.dailyLimitCents))}`,
	];
	if (s.bigSpentCents > 0) lines.push(tr(L, "Big today: {0} (month only)", usd(s.bigSpentCents)));
	lines.push(streak > 0 ? tr(L, "🔥 Streak: {0}", plural(streak, "day", L)) : tr(L, "🔥 Streak: 0 — start a new one tomorrow"));

	const isLastDay = s.date === month.periodEnd;
	if (!isLastDay) {
		if (numbers.overByCents > 0) {
			lines.push(tr(L, "⚠️ This month: {0} over your money to spend", usd(numbers.overByCents)));
		} else {
			lines.push(tr(L, "This month: {0} left to spend · {1} days to go", usd(numbers.leftToSpendCents), s.daysLeft - 1));
		}
		const goal = month.savingsGoalCents > 0 ? tr(L, " (goal {0})", usd(month.savingsGoalCents)) : "";
		lines.push(`${tr(L, "💰 Saved so far this month: {0}", usd(numbers.savedCents))}${goal}`);
		return lines.join("\n");
	}

	lines.push("", tr(L, "📊 Month result: {0} – {1}", prettyDate(month.periodStart, L), prettyDate(month.periodEnd, L)));
	lines.push(tr(L, "Budget {0} · spent {1}", usd(month.budgetCents), usd(s.monthSpentCents)));
	if (month.savingsGoalCents === 0) {
		lines.push(tr(L, "Saved {0}", usd(numbers.savedCents)));
	} else if (numbers.goalMet) {
		lines.push(tr(L, "Saved {0} · ✅ goal of {1} reached!", usd(numbers.savedCents), usd(month.savingsGoalCents)));
	} else {
		const short = month.savingsGoalCents - numbers.savedCents;
		lines.push(tr(L, "Saved {0} · ⚠️ {1} short of your {2} goal", usd(numbers.savedCents), usd(short), usd(month.savingsGoalCents)));
	}
	if (totalSavedCents !== undefined) lines.push(tr(L, "🏦 Total saved since you started: {0}", usd(totalSavedCents)));
	lines.push("", tr(L, "Payday is tomorrow! I'll ask about your new salary at 8:00 AM."));
	return lines.join("\n");
}

const COST_NAMES: Record<string, string> = {
	"food & daily things": "food & daily things",
	fuel: "fuel",
	"internet & phone": "internet & phone",
};

const EVERY_ONE: Record<"day" | "week" | "month", string> = { day: "a day", week: "a week", month: "a month" };

function costEvery(every: Suggestion["costs"][number]["every"], L: Lang): string {
	if (every.count === 1) return tr(L, EVERY_ONE[every.unit]);
	return tr(L, "every {0}", plural(every.count, every.unit, L));
}

export function formatSuggestion(s: Suggestion, salaryCents: number, L: Lang = "en"): string {
	const lines = [tr(L, "💡 Your regular costs in an average month:")];
	for (const c of s.costs) {
		const known = COST_NAMES[c.description];
		const name = known !== undefined ? tr(L, known) : c.description;
		lines.push(`• ${name} ${usd(c.amountCents)} ${costEvery(c.every, L)} → ${usd(c.monthlyCents)}`);
	}
	lines.push(
		tr(L, "Total {0} + 10% for surprises {1} = {2}", usd(s.totalMonthlyCents), usd(s.bufferCents), usd(s.totalMonthlyCents + s.bufferCents)),
	);
	if (s.freeCents <= 0) {
		lines.push(
			"",
			tr(L, "⚠️ These costs are more than your salary ({0}), so I suggest no savings goal for now.", usd(salaryCents)),
			tr(L, "Try lowering a cost, then ask again with /suggest."),
		);
	} else {
		lines.push(
			tr(L, "Salary {0} − that = {1} free", usd(salaryCents), usd(s.freeCents)),
			"",
			tr(L, "✅ Suggested savings goal: {0} a month", usd(s.suggestedGoalCents)),
			tr(L, "   (70% of your free money; the rest is room for unplanned spending)"),
		);
		if (s.ruleGoalCents <= s.freeCents && s.ruleGoalCents !== s.suggestedGoalCents) {
			lines.push(tr(L, "   A common rule is saving 20% of income: {0}", usd(s.ruleGoalCents)));
		}
	}
	lines.push(tr(L, "✅ Suggested daily limit: {0}", usd(s.suggestedLimitCents)));
	return lines.join("\n");
}
