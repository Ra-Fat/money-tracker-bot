import { describe, expect, it } from "vitest";
import type { Expense } from "../../../src/models";
import { expensesToCsv } from "../../../src/views/csv";

const base: Expense = {
	id: 1, batchId: "b", localDate: "2026-12-26", createdAt: "x", description: "lunch",
	originalAmount: 8000, currency: "KHR", rielPerDollar: 4000, usdCents: 200, isBig: false, category: "food",
};

describe("expensesToCsv", () => {
	it("writes a header and one row per expense, keeping what you typed", () => {
		const csv = expensesToCsv([base, { ...base, description: "shoes", originalAmount: 2500, currency: "USD", usdCents: 2500, isBig: true }]);
		expect(csv.split("\r\n")).toEqual([
			"date,category,description,amount,currency,riel_per_dollar,usd,big",
			"2026-12-26,food,lunch,8000,KHR,4000,2.00,no",
			"2026-12-26,food,shoes,25.00,USD,4000,25.00,yes",
			"",
		]);
	});

	it("quotes commas and quotes, and blocks spreadsheet formulas", () => {
		const csv = expensesToCsv([{ ...base, description: 'rice, "big" bag' }, { ...base, description: "=HYPERLINK(1)" }]);
		expect(csv).toContain('"rice, ""big"" bag"');
		expect(csv).toContain("'=HYPERLINK(1)");
	});
});
