import { daysBetween } from "../domain/dates";
import type { Report } from "../domain/report";
import { A4, fitText, Pdf, type RGB } from "../lib/pdf";
import { usd } from "../lib/format-money";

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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function longDate(date: string): string {
	return `${shortDate(date)}, ${date.slice(0, 4)}`;
}

function shortDate(date: string): string {
	return `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`;
}

const BLACK: RGB = [0, 0, 0];
const GREY: RGB = [0.4, 0.4, 0.4];
const LINE: RGB = [0.82, 0.82, 0.82];
const BLUE: RGB = [0.04, 0.31, 0.54];

const LEFT = 48;
const RIGHT = A4.width - 48;
const TOP_ITEMS = 6;

export function renderBill(r: Report): Uint8Array {
	const pdf = new Pdf();
	pdf.addPage();
	const v = verdict(r);

	pdf.text(LEFT, 64, "Money report", { size: 24, bold: true, color: BLUE });
	const status = r.isComplete ? "complete month" : `so far, until ${longDate(r.generatedOn)}`;
	pdf.text(LEFT, 84, `${longDate(r.month.periodStart)} – ${longDate(r.month.periodEnd)}  ·  ${status}`, { size: 10.5, color: GREY });
	pdf.line(LEFT, 98, RIGHT, 98, { color: BLUE, width: 2 });

	pdf.rect(LEFT, 116, 4, 44, { fill: BLUE });
	pdf.text(LEFT + 16, 134, v.title, { size: 16, bold: true, color: BLUE });
	pdf.text(LEFT + 16, 152, fitText(v.sentence, RIGHT - LEFT - 20, 10), { size: 10, color: BLACK });

	const figures: [string, string][] = [
		["Spent", usd(r.spentCents)],
		["Saved", usd(r.numbers.savedCents)],
		[r.numbers.overByCents > 0 ? "Over by" : "Left to spend", usd(r.numbers.overByCents > 0 ? r.numbers.overByCents : r.numbers.leftToSpendCents)],
	];
	const colW = (RIGHT - LEFT) / 3;
	figures.forEach(([label, value], i) => {
		pdf.text(LEFT + i * colW, 192, label, { size: 9.5, color: GREY });
		pdf.text(LEFT + i * colW, 216, value, { size: 20, bold: true, color: BLACK });
	});

	const left: [string, string][] = [
		[r.month.isFirst ? "Budget (first month)" : "Budget (salary)", usd(r.month.budgetCents)],
		["Savings goal", usd(r.month.savingsGoalCents)],
		["Money to spend", usd(r.numbers.spendableCents)],
		["Daily things", usd(r.dailyCents)],
		["Big things", usd(r.bigCents)],
	];
	const right: [string, string][] = [
		["Daily limit", usd(r.dailyLimitCents)],
		["Days within the limit", `${r.daysWithinLimit} of ${r.days.length}`],
		["Average a day", usd(r.averagePerDayCents)],
		["Highest day", r.highestDay ? `${usd(r.highestDay.dailyCents + r.highestDay.bigCents)} (${shortDate(r.highestDay.date)})` : "–"],
		["Expenses logged", String(r.expenses.length)],
	];
	const half = (RIGHT - LEFT - 30) / 2;
	for (const [col, rows] of [[0, left], [1, right]] as const) {
		const x = LEFT + col * (half + 30);
		rows.forEach(([label, value], i) => {
			const y = 252 + i * 19;
			pdf.text(x, y, label, { size: 10, color: GREY });
			pdf.text(x + half, y, value, { size: 10, bold: true, color: BLACK, align: "right" });
			pdf.line(x, y + 6, x + half, y + 6, { color: LINE, width: 0.5 });
		});
	}

	const chartTop = 384;
	const chartH = 130;
	const chartBottom = chartTop + chartH;
	pdf.text(LEFT, chartTop - 14, "Daily spending", { size: 11, bold: true, color: BLACK });
	const maxValue = Math.max(r.dailyLimitCents * 1.25, ...r.days.map((d) => d.dailyCents), 1);
	const slot = (RIGHT - LEFT) / Math.max(r.days.length, 1);
	const barW = Math.max(2, slot * 0.7);
	r.days.forEach((d, i) => {
		const h = (d.dailyCents / maxValue) * chartH;
		const x = LEFT + i * slot + (slot - barW) / 2;
		if (h > 0) pdf.rect(x, chartBottom - h, barW, h, { fill: d.dailyCents > r.dailyLimitCents ? BLACK : BLUE });
		const dayNumber = Number(d.date.slice(8, 10));
		if (i === 0 || dayNumber === 1 || i % 5 === 0) pdf.text(x + barW / 2, chartBottom + 12, String(dayNumber), { size: 7.5, color: GREY, align: "center" });
	});
	pdf.line(LEFT, chartBottom, RIGHT, chartBottom, { color: GREY, width: 0.75 });
	const limitY = chartBottom - (r.dailyLimitCents / maxValue) * chartH;
	pdf.line(LEFT, limitY, RIGHT, limitY, { color: BLACK, width: 0.75, dash: [4, 3] });
	pdf.text(RIGHT, limitY - 4, `limit ${usd(r.dailyLimitCents)}`, { size: 8, color: BLACK, align: "right" });
	pdf.text(LEFT, chartBottom + 26, "Blue: within the limit   Black: over the limit   Big expenses not included", { size: 8, color: GREY });

	let y = 578;
	pdf.text(LEFT, y, "Where the money went", { size: 11, bold: true, color: BLACK });
	y += 20;
	if (r.topItems.length === 0) pdf.text(LEFT, y, "No expenses recorded.", { size: 10, color: GREY });
	for (const item of r.topItems.slice(0, TOP_ITEMS)) {
		const share = r.spentCents > 0 ? item.totalCents / r.spentCents : 0;
		pdf.text(LEFT, y, fitText(item.description, 160, 10), { size: 10, color: BLACK });
		pdf.text(LEFT + 190, y, `${item.count}×`, { size: 10, color: GREY, align: "right" });
		pdf.rect(LEFT + 205, y - 8, 190 * share, 9, { fill: BLUE });
		pdf.text(LEFT + 402, y, `${Math.round(share * 100)}%`, { size: 9, color: GREY });
		pdf.text(RIGHT, y, usd(item.totalCents), { size: 10, bold: true, color: BLACK, align: "right" });
		y += 19;
	}

	pdf.line(LEFT, 790, RIGHT, 790, { color: LINE });
	pdf.text(LEFT, 806, `Generated ${longDate(r.generatedOn)}  ·  send /export for every expense`, { size: 8, color: GREY });
	return pdf.toBytes(`Money report ${r.month.periodStart}`);
}
