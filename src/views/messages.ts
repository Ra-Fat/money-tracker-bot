import { CATEGORY_EMOJI, CATEGORY_LABEL_EN } from "../domain/categories";
import { daysBetween } from "../domain/dates";
import { LEVEL_EMOJI } from "../domain/money";
import { everyLabel, type Suggestion } from "../domain/suggest";
import { formatAmount, usd } from "../lib/format-money";
import { nextDueAfter, WEEKDAYS } from "../domain/recurring";
import type { Category, Expense, NewExpense, Recurring } from "../models";
import type { Snapshot } from "../services/ledger.service";

export { formatAmount, usd };

export function formatExpenseLine(e: Pick<NewExpense, "description" | "originalAmount" | "currency" | "usdCents" | "isBig" | "category">): string {
	const original = formatAmount(e.originalAmount, e.currency);
	const converted = e.currency === "KHR" ? ` (${usd(e.usdCents)})` : "";
	return `${CATEGORY_EMOJI[e.category]} ${e.description} — ${original}${converted}${e.isBig ? " (big)" : ""}`;
}

export function formatStatus(s: Snapshot): string {
	const lines: string[] = [];
	const left = s.dailyLimitCents - s.dailySpentCents;
	const todayLeft = left >= 0 ? `${usd(left)} left today` : `${usd(-left)} over today's limit`;
	lines.push(`${LEVEL_EMOJI[s.level]} Today: ${usd(s.dailySpentCents)} of ${usd(s.dailyLimitCents)} · ${todayLeft}`);
	if (s.bigSpentCents > 0) {
		lines.push(`Big today: ${usd(s.bigSpentCents)} (month only)`);
	}
	const days = `${s.daysLeft} day${s.daysLeft === 1 ? "" : "s"} left`;
	if (s.numbers.overByCents > 0) {
		lines.push(`This month: ${usd(s.numbers.overByCents)} over your money to spend · ${days}`);
		lines.push(`⚠️ Going over is OK, but it comes out of your savings (now ${usd(s.numbers.savedCents)}).`);
	} else {
		lines.push(`This month: ${usd(s.numbers.leftToSpendCents)} left to spend · ${days}`);
	}
	return lines.join("\n");
}

export function formatSavedReply(expenses: NewExpense[], s: Snapshot): string {
	return ["✅ Saved", ...expenses.map(formatExpenseLine), "", formatStatus(s)].join("\n");
}

export function formatRecurringLogged(expenses: NewExpense[], s: Snapshot): string {
	return ["🔁 Paid today, logged for you:", ...expenses.map(formatExpenseLine), "", formatStatus(s)].join("\n");
}

function ordinalDay(n: number): string {
	const teen = n % 100 >= 11 && n % 100 <= 13;
	return `${n}${teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

export function everyText(r: Pick<Recurring, "every" | "day">): string {
	return r.every === "week" ? `every ${WEEKDAYS[r.day]}` : `every month on the ${ordinalDay(r.day)}`;
}

export function formatRecurringLine(r: Recurring): string {
	return `${CATEGORY_EMOJI[r.category]} ${r.description} — ${formatAmount(r.amount, r.currency)}, ${everyText(r)}`;
}

export function formatRecurringList(list: Recurring[]): string {
	if (list.length === 0) {
		return [
			"🔁 Regular costs",
			"",
			"You have none yet. Add things you pay again and again, like internet or a phone plan, and I'll log them for you automatically on the day you pay.",
		].join("\n");
	}
	return [
		"🔁 Regular costs, logged for you automatically at 7:00 AM:",
		"",
		...list.map(formatRecurringLine),
		"",
		"They count for the month, not your daily limit. Tap 🗑 to remove one.",
	].join("\n");
}

export function formatRecurringAdded(r: Recurring, today: string): string {
	return [
		`✅ Added: ${formatRecurringLine(r)}`,
		`The first one will be logged on ${prettyDate(nextDueAfter(r, today))}.`,
		"If you already paid today, log it as usual.",
	].join("\n");
}

export function formatUndone(count: number, s: Snapshot): string {
	return [`↩️ Undone: removed ${count} expense${count === 1 ? "" : "s"}.`, "", formatStatus(s)].join("\n");
}

export function formatErrors(errors: string[]): string {
	const list = errors.map((e) => `❌ ${e}`).join("\n");
	if (errors.length === 1) return list;
	return `${list}\n\nNothing was saved. Fix the lines and send the whole message again.`;
}

export const HELP_TEXT = [
	"Tap a category button below, then tap or type the amount. That's it!",
	"",
	"Or type what you spend, one per line:",
	"",
	"lunch 8000r   → riel",
	"coffee 1.5    → dollars (no currency = $)",
	"big shoes 25  → a rare, larger cost (counts for the month, not the daily limit)",
	"",
	"You can send several lines in one message, and tap Undo if you made a mistake.",
	"",
	"/today — today's expenses",
	"/month — this month so far",
	"/bill — this month's bill as a PDF (/bill last for last month)",
	"/help — show this message and the category buttons",
	"/salary 600 — change your salary",
	"/save 100 — change your savings goal (0 = none)",
	"/limit 12 — change your daily limit",
	"/rate 4100 — change the riel rate",
	"/suggest — suggest a savings goal and daily limit from your costs",
	"/cancel — stop answering a question",
	"/recurring — costs you pay regularly (internet, phone…), logged automatically",
	"/clear — delete today's, this month's or all expenses",
	"/export — download all your expenses as a spreadsheet (CSV)",
	"/setup — answer the setup questions again",
	"/privacy — what is stored and how to delete it",
].join("\n");

export const PRIVACY_TEXT = [
	"🔒 Privacy",
	"I store only what you send me: your setup answers and your expenses, linked to your Telegram account number. Other users can never see them.",
	"/export downloads everything I have about you. /clear → Everything deletes all of it, right away.",
].join("\n\n");

export const SLOW_DOWN_TEXT = "⏳ That's a lot of messages at once. Please wait a minute and try again.";

export function prettyDate(date: string): string {
	return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
		timeZone: "UTC",
		weekday: "short",
		month: "short",
		day: "numeric",
	});
}

export function formatToday(expenses: Expense[], s: Snapshot): string {
	const list = expenses.length > 0 ? expenses.map(formatExpenseLine) : ["Nothing logged today yet."];
	return [`📅 Today, ${prettyDate(s.date)}`, ...list, "", formatStatus(s)].join("\n");
}

export function formatMonth(s: Snapshot, byCategory: { category: Category; cents: number }[] = []): string {
	const { month, numbers } = s;
	const totalDays = daysBetween(month.periodStart, month.periodEnd);
	const dayNumber = totalDays - s.daysLeft + 1;
	const lines = [
		`📆 This month: ${prettyDate(month.periodStart)} – ${prettyDate(month.periodEnd)}`,
		`Day ${dayNumber} of ${totalDays} · ${s.daysLeft} day${s.daysLeft === 1 ? "" : "s"} left`,
		"",
		`Budget: ${usd(month.budgetCents)}${month.isFirst ? " (money you had left)" : " (salary)"}`,
		`Savings goal: ${usd(month.savingsGoalCents)}`,
		`Money to spend: ${usd(numbers.spendableCents)}`,
		"",
		`Spent: ${usd(s.monthSpentCents)}`,
		`  • daily: ${usd(s.monthSpentCents - s.monthBigCents)}`,
		`  • big: ${usd(s.monthBigCents)}`,
	];
	if (byCategory.length > 0) {
		lines.push("", "By category:");
		for (const c of byCategory) {
			const share = s.monthSpentCents > 0 ? Math.round((c.cents / s.monthSpentCents) * 100) : 0;
			lines.push(`${CATEGORY_EMOJI[c.category]} ${CATEGORY_LABEL_EN[c.category]}: ${usd(c.cents)} (${share}%)`);
		}
		lines.push("");
	}
	if (numbers.overByCents > 0) {
		lines.push(`⚠️ ${usd(numbers.overByCents)} over your money to spend. It comes out of your savings.`);
	} else {
		const perDay = Math.floor(numbers.leftToSpendCents / s.daysLeft);
		lines.push(`Left to spend: ${usd(numbers.leftToSpendCents)} · about ${usd(perDay)} a day`);
	}
	const goal = month.savingsGoalCents > 0 ? (numbers.goalMet ? " ✅ on track for your goal" : " ⚠️ below your goal") : "";
	lines.push(`Saved so far: ${usd(numbers.savedCents)}${goal}`);
	return lines.join("\n");
}

export const REMINDER_TEXT = "📝 Nothing logged today yet. Did you spend anything?\nSend it now, or tap the button if you spent nothing.";

export interface NightlyInput {
	snapshot: Snapshot;
	streak: number;

	totalSavedCents?: number;
}

export function formatNightly({ snapshot: s, streak, totalSavedCents }: NightlyInput): string {
	const { month, numbers } = s;
	const lines = [
		`🌙 Day summary, ${prettyDate(s.date)}`,
		`${LEVEL_EMOJI[s.level]} Spent today: ${usd(s.dailySpentCents)} of ${usd(s.dailyLimitCents)}`,
	];
	if (s.bigSpentCents > 0) lines.push(`Big today: ${usd(s.bigSpentCents)} (month only)`);
	lines.push(streak > 0 ? `🔥 Streak: ${streak} day${streak === 1 ? "" : "s"}` : "🔥 Streak: 0 — start a new one tomorrow");

	const isLastDay = s.date === month.periodEnd;
	if (!isLastDay) {
		if (numbers.overByCents > 0) {
			lines.push(`⚠️ This month: ${usd(numbers.overByCents)} over your money to spend`);
		} else {
			lines.push(`This month: ${usd(numbers.leftToSpendCents)} left to spend · ${s.daysLeft - 1} days to go`);
		}
		const goal = month.savingsGoalCents > 0 ? ` (goal ${usd(month.savingsGoalCents)})` : "";
		lines.push(`💰 Saved so far this month: ${usd(numbers.savedCents)}${goal}`);
		return lines.join("\n");
	}

	lines.push("", `📊 Month result: ${prettyDate(month.periodStart)} – ${prettyDate(month.periodEnd)}`);
	lines.push(`Budget ${usd(month.budgetCents)} · spent ${usd(s.monthSpentCents)}`);
	if (month.savingsGoalCents === 0) {
		lines.push(`Saved ${usd(numbers.savedCents)}`);
	} else if (numbers.goalMet) {
		lines.push(`Saved ${usd(numbers.savedCents)} · ✅ goal of ${usd(month.savingsGoalCents)} reached!`);
	} else {
		const short = month.savingsGoalCents - numbers.savedCents;
		lines.push(`Saved ${usd(numbers.savedCents)} · ⚠️ ${usd(short)} short of your ${usd(month.savingsGoalCents)} goal`);
	}
	if (totalSavedCents !== undefined) lines.push(`🏦 Total saved since you started: ${usd(totalSavedCents)}`);
	lines.push("", "Payday is tomorrow! I'll ask about your new salary at 8:00 AM.");
	return lines.join("\n");
}

export function formatSuggestion(s: Suggestion, salaryCents: number): string {
	const lines = ["💡 Your regular costs in an average month:"];
	for (const c of s.costs) {
		lines.push(`• ${c.description} ${usd(c.amountCents)} ${everyLabel(c.every)} → ${usd(c.monthlyCents)}`);
	}
	lines.push(
		`Total ${usd(s.totalMonthlyCents)} + 10% for surprises ${usd(s.bufferCents)} = ${usd(s.totalMonthlyCents + s.bufferCents)}`,
	);
	if (s.freeCents <= 0) {
		lines.push(
			"",
			`⚠️ These costs are more than your salary (${usd(salaryCents)}), so I suggest no savings goal for now.`,
			"Try lowering a cost, then ask again with /suggest.",
		);
	} else {
		lines.push(
			`Salary ${usd(salaryCents)} − that = ${usd(s.freeCents)} free`,
			"",
			`✅ Suggested savings goal: ${usd(s.suggestedGoalCents)} a month`,
			"   (70% of your free money; the rest is room for unplanned spending)",
		);
		if (s.ruleGoalCents <= s.freeCents && s.ruleGoalCents !== s.suggestedGoalCents) {
			lines.push(`   A common rule is saving 20% of income: ${usd(s.ruleGoalCents)}`);
		}
	}
	lines.push(`✅ Suggested daily limit: ${usd(s.suggestedLimitCents)}`);
	return lines.join("\n");
}
