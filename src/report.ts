// The monthly bill: first the numbers (buildReport, pure), then the PDF
// layout (renderBill), drawn with the tiny writer in pdf.ts.

import { addDays, daysBetween } from "./dates";
import type { Expense, Month } from "./db";
import { formatAmount, usd } from "./format";
import { monthNumbers, type MonthNumbers } from "./money";
import { A4, fitText, Pdf, type RGB } from "./pdf";

export interface DayTotal {
	date: string;
	dailyCents: number;
	bigCents: number;
}

export interface TopItem {
	description: string;
	count: number;
	totalCents: number;
}

export interface Report {
	month: Month;
	numbers: MonthNumbers;
	isComplete: boolean; // the whole month is over (or it's its last day)
	generatedOn: string;
	dailyLimitCents: number;
	spentCents: number;
	dailyCents: number;
	bigCents: number;
	days: DayTotal[]; // every day from the start until today (or the end)
	daysWithinLimit: number;
	daysOverLimit: number;
	averagePerDayCents: number;
	highestDay: DayTotal | null;
	topItems: TopItem[];
	expenses: Expense[];
}

export function buildReport(month: Month, expenses: Expense[], dailyLimitCents: number, today: string): Report {
	const lastDay = today < month.periodEnd ? today : month.periodEnd;
	const dayCount = Math.max(1, daysBetween(month.periodStart, lastDay));

	// One entry per day, zero when nothing was spent.
	const byDate = new Map<string, DayTotal>();
	for (let i = 0; i < dayCount; i++) {
		const date = addDays(month.periodStart, i);
		byDate.set(date, { date, dailyCents: 0, bigCents: 0 });
	}
	for (const e of expenses) {
		const day = byDate.get(e.localDate);
		if (!day) continue;
		if (e.isBig) day.bigCents += e.usdCents;
		else day.dailyCents += e.usdCents;
	}
	const days = [...byDate.values()];
	const dailyCents = days.reduce((s, d) => s + d.dailyCents, 0);
	const bigCents = days.reduce((s, d) => s + d.bigCents, 0);
	const spentCents = dailyCents + bigCents;

	// Group by description ("Lunch" and "lunch" together), biggest first.
	const groups = new Map<string, TopItem>();
	for (const e of expenses) {
		const key = e.description.trim().toLowerCase();
		const g = groups.get(key) ?? { description: e.description.trim(), count: 0, totalCents: 0 };
		g.count++;
		g.totalCents += e.usdCents;
		groups.set(key, g);
	}

	const highestDay = days.reduce<DayTotal | null>(
		(best, d) => (d.dailyCents + d.bigCents > (best ? best.dailyCents + best.bigCents : 0) ? d : best),
		null,
	);

	return {
		month,
		numbers: monthNumbers({ budgetCents: month.budgetCents, savingsGoalCents: month.savingsGoalCents, spentCents }),
		isComplete: today >= month.periodEnd,
		generatedOn: today,
		dailyLimitCents,
		spentCents,
		dailyCents,
		bigCents,
		days,
		daysWithinLimit: days.filter((d) => d.dailyCents <= dailyLimitCents).length,
		daysOverLimit: days.filter((d) => d.dailyCents > dailyLimitCents).length,
		averagePerDayCents: Math.round(spentCents / dayCount),
		highestDay,
		topItems: [...groups.values()].sort((a, b) => b.totalCents - a.totalCents).slice(0, 8),
		expenses: [...expenses].sort((a, b) => (a.localDate === b.localDate ? a.id - b.id : a.localDate < b.localDate ? -1 : 1)),
	};
}

// "Under target" / "over target", with one sentence that explains it.
export function verdict(r: Report): { title: string; good: boolean; sentence: string } {
	const { numbers, month } = r;
	const good = numbers.overByCents === 0;
	if (r.isComplete) {
		if (good) {
			const extra = numbers.savedCents - month.savingsGoalCents;
			return {
				title: "UNDER TARGET",
				good,
				sentence:
					month.savingsGoalCents > 0
						? `You spent ${usd(r.spentCents)} of your ${usd(numbers.spendableCents)} and saved ${usd(numbers.savedCents)}, ${usd(extra)} more than your ${usd(month.savingsGoalCents)} goal.`
						: `You spent ${usd(r.spentCents)} of your ${usd(numbers.spendableCents)} and saved ${usd(numbers.savedCents)}.`,
			};
		}
		return {
			title: "OVER TARGET",
			good,
			sentence:
				numbers.savedCents >= 0
					? `You spent ${usd(numbers.overByCents)} more than planned, so you saved ${usd(numbers.savedCents)} of your ${usd(month.savingsGoalCents)} goal.`
					: `You spent ${usd(-numbers.savedCents)} more than your whole budget.`,
		};
	}
	if (good) {
		const daysLeft = daysBetween(r.generatedOn, month.periodEnd);
		return {
			title: "ON TRACK",
			good,
			sentence: `So far you spent ${usd(r.spentCents)} of ${usd(numbers.spendableCents)}. ${usd(numbers.leftToSpendCents)} left for ${daysLeft} more day${daysLeft === 1 ? "" : "s"}.`,
		};
	}
	return {
		title: "OVER TARGET SO FAR",
		good,
		sentence: `You are ${usd(numbers.overByCents)} over your money to spend. It comes out of your savings.`,
	};
}

// "2026-12-25" -> "Dec 25, 2026". Plain string work on purpose: Intl's
// toLocaleDateString is slow, and this runs for every row of the bill.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function longDate(date: string): string {
	return `${shortDate(date)}, ${date.slice(0, 4)}`;
}
// "2026-12-25" -> "Dec 25"
function shortDate(date: string): string {
	return `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`;
}

const INK: RGB = [0.06, 0.07, 0.1];
const SOFT: RGB = [0.38, 0.41, 0.47];
const LINE: RGB = [0.85, 0.86, 0.89];
const BLUE: RGB = [0.04, 0.31, 0.54];
const RED: RGB = [0.76, 0.07, 0.12];
const GREEN: RGB = [0.1, 0.5, 0.26];
const WHITE: RGB = [1, 1, 1];

const LEFT = 40;
const RIGHT = A4.width - 40;

function footer(pdf: Pdf, page: number, total: number, r: Report): void {
	pdf.line(LEFT, 808, RIGHT, 808, { color: LINE });
	pdf.text(LEFT, 822, `Money report ${longDate(r.month.periodStart)} – ${longDate(r.month.periodEnd)}`, { size: 8, color: SOFT });
	pdf.text(RIGHT, 822, `Page ${page} of ${total}`, { size: 8, color: SOFT, align: "right" });
}

// Draws the bill: page 1 summary + chart + top spending, then all expenses.
export function renderBill(r: Report): Uint8Array {
	const pdf = new Pdf();
	pdf.addPage();
	const v = verdict(r);
	const accent = v.good ? GREEN : RED;

	// Header band
	pdf.rect(0, 0, A4.width, 96, { fill: BLUE });
	pdf.text(LEFT, 48, "Money report", { size: 26, bold: true, color: WHITE });
	const status = r.isComplete ? "complete month" : `so far, until ${longDate(r.generatedOn)}`;
	pdf.text(LEFT, 74, `${longDate(r.month.periodStart)} – ${longDate(r.month.periodEnd)}  ·  ${status}`, { size: 11, color: WHITE });
	pdf.text(RIGHT, 48, `Generated ${longDate(r.generatedOn)}`, { size: 9, color: WHITE, align: "right" });

	// Verdict banner
	pdf.rect(LEFT, 116, RIGHT - LEFT, 62, { fill: v.good ? [0.91, 0.96, 0.92] : [0.99, 0.91, 0.91] });
	pdf.rect(LEFT, 116, 6, 62, { fill: accent });
	pdf.text(LEFT + 20, 141, v.title, { size: 17, bold: true, color: accent });
	pdf.text(LEFT + 20, 162, fitText(v.sentence, RIGHT - LEFT - 34, 10.5), { size: 10.5, color: INK });

	// Three key figures
	const figures: [string, string, RGB][] = [
		["Spent", usd(r.spentCents), INK],
		["Saved", usd(r.numbers.savedCents), r.numbers.goalMet ? GREEN : RED],
		[r.numbers.overByCents > 0 ? "Over by" : "Left to spend", usd(r.numbers.overByCents > 0 ? r.numbers.overByCents : r.numbers.leftToSpendCents), r.numbers.overByCents > 0 ? RED : INK],
	];
	const colW = (RIGHT - LEFT) / 3;
	figures.forEach(([label, value, c], i) => {
		pdf.text(LEFT + i * colW, 206, label, { size: 9.5, color: SOFT });
		pdf.text(LEFT + i * colW, 232, value, { size: 22, bold: true, color: c });
	});

	// Details in two columns
	const left: [string, string][] = [
		[r.month.isFirst ? "Budget (money you had left)" : "Budget (salary)", usd(r.month.budgetCents)],
		["Savings goal", usd(r.month.savingsGoalCents)],
		["Money to spend", usd(r.numbers.spendableCents)],
		["Spent on daily things", usd(r.dailyCents)],
		["Spent on big things", usd(r.bigCents)],
		["Total spent", usd(r.spentCents)],
	];
	const right: [string, string][] = [
		["Daily limit", usd(r.dailyLimitCents)],
		["Days within the limit", `${r.daysWithinLimit} of ${r.days.length}`],
		["Days over the limit", String(r.daysOverLimit)],
		["Average a day", usd(r.averagePerDayCents)],
		["Highest day", r.highestDay ? `${usd(r.highestDay.dailyCents + r.highestDay.bigCents)} (${shortDate(r.highestDay.date)})` : "–"],
		["Expenses logged", String(r.expenses.length)],
	];
	const half = (RIGHT - LEFT - 30) / 2;
	for (const [col, rows] of [[0, left], [1, right]] as const) {
		const x = LEFT + col * (half + 30);
		rows.forEach(([label, value], i) => {
			const y = 270 + i * 20;
			pdf.text(x, y, label, { size: 10, color: SOFT });
			pdf.text(x + half, y, value, { size: 10, bold: true, align: "right" });
			pdf.line(x, y + 6, x + half, y + 6, { color: LINE, width: 0.5 });
		});
	}

	// Chart: daily spending per day, with the daily limit as a dashed line
	const chartTop = 420;
	const chartH = 140;
	const chartBottom = chartTop + chartH;
	pdf.text(LEFT, chartTop - 14, "Daily spending (big expenses not included)", { size: 11, bold: true });
	const maxValue = Math.max(r.dailyLimitCents * 1.25, ...r.days.map((d) => d.dailyCents), 1);
	const slot = (RIGHT - LEFT) / Math.max(r.days.length, 1);
	const barW = Math.max(2, slot * 0.7);
	r.days.forEach((d, i) => {
		const h = (d.dailyCents / maxValue) * chartH;
		const x = LEFT + i * slot + (slot - barW) / 2;
		if (h > 0) pdf.rect(x, chartBottom - h, barW, h, { fill: d.dailyCents > r.dailyLimitCents ? RED : BLUE });
		const dayNumber = Number(d.date.slice(8, 10));
		if (i === 0 || dayNumber === 1 || i % 5 === 0) pdf.text(x + barW / 2, chartBottom + 12, String(dayNumber), { size: 7.5, color: SOFT, align: "center" });
	});
	pdf.line(LEFT, chartBottom, RIGHT, chartBottom, { color: SOFT, width: 0.75 });
	const limitY = chartBottom - (r.dailyLimitCents / maxValue) * chartH;
	pdf.line(LEFT, limitY, RIGHT, limitY, { color: RED, width: 1, dash: [4, 3] });
	pdf.text(RIGHT, limitY - 4, `limit ${usd(r.dailyLimitCents)}`, { size: 8, color: RED, align: "right" });

	// Top spending
	let y = 614;
	pdf.text(LEFT, y, "Where the money went", { size: 11, bold: true });
	y += 18;
	if (r.topItems.length === 0) pdf.text(LEFT, y, "No expenses recorded.", { size: 10, color: SOFT });
	for (const item of r.topItems) {
		const share = r.spentCents > 0 ? item.totalCents / r.spentCents : 0;
		pdf.text(LEFT, y, fitText(item.description, 170, 10), { size: 10 });
		pdf.text(LEFT + 200, y, `${item.count}×`, { size: 10, color: SOFT, align: "right" });
		pdf.rect(LEFT + 215, y - 8, 200 * share, 9, { fill: BLUE });
		pdf.text(LEFT + 422, y, `${Math.round(share * 100)}%`, { size: 9, color: SOFT });
		pdf.text(RIGHT, y, usd(item.totalCents), { size: 10, bold: true, align: "right" });
		y += 18;
	}

	// All expenses, as many pages as needed
	const rowsPerPage = 46;
	const pagesNeeded = Math.max(1, Math.ceil(r.expenses.length / rowsPerPage));
	const totalPages = 1 + (r.expenses.length > 0 ? pagesNeeded : 0);
	footer(pdf, 1, totalPages, r);
	for (let p = 0; p < pagesNeeded && r.expenses.length > 0; p++) {
		pdf.addPage();
		pdf.text(LEFT, 56, p === 0 ? "All expenses" : "All expenses (continued)", { size: 18, bold: true });
		const cols = { date: LEFT, desc: LEFT + 78, orig: LEFT + 395, usd: LEFT + 470, big: LEFT + 482 };
		pdf.text(cols.date, 84, "Date", { size: 9, bold: true, color: SOFT });
		pdf.text(cols.desc, 84, "Description", { size: 9, bold: true, color: SOFT });
		pdf.text(cols.orig, 84, "Amount", { size: 9, bold: true, color: SOFT, align: "right" });
		pdf.text(cols.usd, 84, "In USD", { size: 9, bold: true, color: SOFT, align: "right" });
		pdf.line(LEFT, 90, RIGHT, 90, { color: SOFT, width: 0.75 });
		let lastDate = "";
		r.expenses.slice(p * rowsPerPage, (p + 1) * rowsPerPage).forEach((e, i) => {
			const rowY = 106 + i * 15;
			if (i % 2 === 1) pdf.rect(LEFT, rowY - 10.5, RIGHT - LEFT, 15, { fill: [0.96, 0.965, 0.975] });
			if (e.localDate !== lastDate) pdf.text(cols.date, rowY, shortDate(e.localDate), { size: 9.5 });
			lastDate = e.localDate;
			pdf.text(cols.desc, rowY, fitText(e.description, 260, 9.5), { size: 9.5 });
			pdf.text(cols.orig, rowY, formatAmount(e.originalAmount, e.currency), { size: 9.5, color: SOFT, align: "right" });
			pdf.text(cols.usd, rowY, usd(e.usdCents), { size: 9.5, bold: true, align: "right" });
			if (e.isBig) pdf.text(cols.big, rowY, "big", { size: 8, color: RED });
		});
		footer(pdf, p + 2, totalPages, r);
	}
	return pdf.toBytes(`Money report ${r.month.periodStart}`);
}
