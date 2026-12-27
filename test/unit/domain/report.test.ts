import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addDays } from "../../../src/domain/dates";
import type { Expense, Month } from "../../../src/models";
import { textWidth, toWinAnsi } from "../../../src/lib/pdf";
import { buildReport } from "../../../src/domain/report";
import { renderBill, verdict } from "../../../src/views/bill.view";

const month: Month = { periodStart: "2026-12-25", periodEnd: "2027-01-24", budgetCents: 50000, savingsGoalCents: 10000, isFirst: false };
let id = 0;
function e(date: string, description: string, usdCents: number, o: Partial<Expense> = {}): Expense {
	return { id: ++id, batchId: "b", localDate: date, createdAt: "", description, originalAmount: usdCents, currency: "USD", rielPerDollar: 4000, usdCents, isBig: false, ...o };
}

// A realistic month: food most days, fuel every 3 days, internet weekly, one big purchase.
function sampleMonth(): Expense[] {
	const list: Expense[] = [];
	for (let i = 0; i < 31; i++) {
		const d = addDays("2026-12-25", i);
		list.push(e(d, "lunch", 0, { currency: "KHR", originalAmount: 8000 + (i % 3) * 2000, usdCents: 200 + (i % 3) * 50 }));
		if (i % 2 === 0) list.push(e(d, "coffee", 150));
		if (i % 3 === 0) list.push(e(d, "fuel", 250));
		if (i % 7 === 0) list.push(e(d, "internet", 100));
		if (i === 9) list.push(e(d, "dinner with friends", 1400));
	}
	list.push(e("2027-01-05", "shoes", 2500, { isBig: true }));
	return list;
}

describe("buildReport", () => {
	it("totals daily vs big, counts days within the limit, ranks top items", () => {
		const r = buildReport(month, [e("2026-12-25", "lunch", 300), e("2026-12-25", "Lunch", 200), e("2026-12-26", "dinner", 1500), e("2026-12-26", "shoes", 2500, { isBig: true })], 1000, "2026-12-27");
		expect(r.days.map((d) => d.dailyCents)).toEqual([500, 1500, 0]);
		expect(r).toMatchObject({ dailyCents: 2000, bigCents: 2500, spentCents: 4500, daysWithinLimit: 2, daysOverLimit: 1, isComplete: false });
		expect(r.topItems[0]).toEqual({ description: "shoes", count: 1, totalCents: 2500 });
		expect(r.topItems.find((t) => t.description.toLowerCase() === "lunch")).toMatchObject({ count: 2, totalCents: 500 });
		expect(r.highestDay?.date).toBe("2026-12-26");
		expect(r.averagePerDayCents).toBe(1500);
	});

	it("verdict: under / over target for a complete month, on track for a partial one", () => {
		expect(verdict(buildReport(month, [e("2027-01-01", "x", 30000)], 1000, "2027-01-24")).title).toBe("UNDER TARGET");
		expect(verdict(buildReport(month, [e("2027-01-01", "x", 45000)], 1000, "2027-01-25")).title).toBe("OVER TARGET");
		expect(verdict(buildReport(month, [e("2026-12-26", "x", 1000)], 1000, "2026-12-27")).title).toBe("ON TRACK");
		expect(verdict(buildReport(month, [e("2026-12-26", "x", 45000)], 1000, "2026-12-27")).title).toBe("OVER TARGET SO FAR");
	});
});

describe("renderBill (PDF)", () => {
	it("writes a valid PDF: header, objects at the offsets the xref table says, %%EOF", () => {
		const bytes = renderBill(buildReport(month, sampleMonth(), 1000, "2027-01-24"));
		const text = new TextDecoder("latin1").decode(bytes);
		expect(text.startsWith("%PDF-1.4")).toBe(true);
		expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
		const xrefAt = Number(/startxref\n(\d+)/.exec(text)![1]);
		expect(text.slice(xrefAt, xrefAt + 4)).toBe("xref");
		const offsets = [...text.slice(xrefAt).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
		offsets.forEach((off, i) => expect(text.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
		expect(text).toContain("(UNDER TARGET)");
		expect(text).toContain("/Count 3"); // summary page + 2 pages of expenses
		if (process.env.SAMPLE_PDF) writeFileSync(process.env.SAMPLE_PDF, bytes);
	});

	it("encodes text safely for the built-in fonts", () => {
		expect(toWinAnsi("lunch 8,000៛")).toBe("lunch 8,000 riel");
		expect(toWinAnsi("បាយ")).toBe("???"); // Khmer can't be shown by Helvetica
		expect(textWidth("ab", 10)).toBeCloseTo(11.12);
	});
});
