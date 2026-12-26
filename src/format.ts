// Turns data into the text the bot sends you.
// Pure functions: data in, text out. No Telegram here, so it's easy to test.

import { daysBetween } from "./dates";
import type { Expense, NewExpense } from "./db";
import type { Snapshot } from "./ledger";
import { LEVEL_EMOJI } from "./money";
import type { Currency } from "./parse";
import { everyLabel, type Suggestion } from "./suggest";

// 1234567 -> "1,234,567". Adds a comma before every group of 3 digits
// counted from the right. (\B = "not at the start", (?=(\d{3})+$) = "followed
// by a multiple of 3 digits until the end".)
function withThousands(n: number): string {
	return String(n).replace(/\B(?=(\d{3})+$)/g, ",");
}

// Amounts are stored as whole numbers (cents for USD, riel for KHR).
// We split cents with integer math, never by dividing into a decimal:
// 150 -> 1 dollar and 50 cents -> "$1.50".
export function formatAmount(amount: number, currency: Currency): string {
	if (currency === "KHR") {
		return `${withThousands(amount)}៛`;
	}
	const dollars = Math.floor(amount / 100);
	const cents = amount % 100;
	return `$${withThousands(dollars)}.${String(cents).padStart(2, "0")}`;
}

// Dollars from cents, shorter name for the many places that need it.
export function usd(cents: number): string {
	return cents < 0 ? `-${formatAmount(-cents, "USD")}` : formatAmount(cents, "USD");
}

// One saved expense: "• lunch — 8,000៛ ($2.00)", "• shoes — $25.00 (big)".
export function formatExpenseLine(e: Pick<NewExpense, "description" | "originalAmount" | "currency" | "usdCents" | "isBig">): string {
	const original = formatAmount(e.originalAmount, e.currency);
	const converted = e.currency === "KHR" ? ` (${usd(e.usdCents)})` : "";
	return `• ${e.description} — ${original}${converted}${e.isBig ? " (big)" : ""}`;
}

// The status block shown after every expense, Undo, /today...
//   🟢 Today: $3.50 of $10.00 · $6.50 left today
//   Big today: $25.00 (month only)
//   This month: $250.00 left to spend · 12 days left
//   ⚠️ over-budget warning (never blocks, just tells you)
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

// The reply after expenses are saved.
export function formatSavedReply(expenses: NewExpense[], s: Snapshot): string {
	return ["✅ Saved", ...expenses.map(formatExpenseLine), "", formatStatus(s)].join("\n");
}

// The message after tapping Undo.
export function formatUndone(count: number, s: Snapshot): string {
	return [`↩️ Undone: removed ${count} expense${count === 1 ? "" : "s"}.`, "", formatStatus(s)].join("\n");
}

// The reply when some lines could not be read. With several errors we remind
// you of the all-or-nothing rule, so you know to resend the whole message.
export function formatErrors(errors: string[]): string {
	const list = errors.map((e) => `❌ ${e}`).join("\n");
	if (errors.length === 1) return list;
	return `${list}\n\nNothing was saved. Fix the lines and send the whole message again.`;
}

// The reply to /start (after setup).
export const HELP_TEXT = [
	"Send me what you spend, one per line:",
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
	"/salary 600 — change your salary",
	"/save 100 — change your savings goal (0 = none)",
	"/limit 12 — change your daily limit",
	"/rate 4100 — change the riel rate",
	"/suggest — suggest a savings goal and daily limit from your costs",
	"/cancel — stop answering a question",
	"/clear — delete today's, this month's or all expenses",
	"/setup — answer the setup questions again",
].join("\n");

// "2026-12-26" -> "Sat, Dec 26". The date is read as UTC so it never shifts.
export function prettyDate(date: string): string {
	return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
		timeZone: "UTC",
		weekday: "short",
		month: "short",
		day: "numeric",
	});
}

// /today: every expense today, then the usual status.
export function formatToday(expenses: Expense[], s: Snapshot): string {
	const list = expenses.length > 0 ? expenses.map(formatExpenseLine) : ["Nothing logged today yet."];
	return [`📅 Today, ${prettyDate(s.date)}`, ...list, "", formatStatus(s)].join("\n");
}

// /month: the money month so far.
export function formatMonth(s: Snapshot): string {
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

// The 9 PM reminder when nothing is logged yet.
export const REMINDER_TEXT = "📝 Nothing logged today yet. Did you spend anything?\nSend it now, or tap the button if you spent nothing.";

export interface NightlyInput {
	snapshot: Snapshot;
	streak: number;
	// Only on the day before payday: the month result.
	totalSavedCents?: number;
}

// The 11:59 PM summary (+ the month result on the day before payday).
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

	// Last day of the money month: the result.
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

// "Help me decide": the breakdown and the suggestion.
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
