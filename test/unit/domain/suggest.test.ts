import { describe, expect, it } from "vitest";
import { everyLabel, monthlyFromEvery, suggest, type Cost } from "../../../src/domain/suggest";

function cost(description: string, amountCents: number, count: number, unit: Cost["every"]["unit"]): Cost {
	return { description, amountCents, every: { count, unit }, monthlyCents: monthlyFromEvery(amountCents, count, unit) };
}

describe("monthly cost (average month = 365/12 days)", () => {
	it("converts each frequency to a month", () => {
		expect(monthlyFromEvery(400, 1, "day")).toBe(12167); // $4 × 30.42
		expect(monthlyFromEvery(100, 1, "week")).toBe(435); // $1 × 4.35 weeks
		expect(monthlyFromEvery(250, 3, "day")).toBe(2535); // $2.50 × 10.14
		expect(monthlyFromEvery(500, 1, "month")).toBe(500);
		expect(monthlyFromEvery(3000, 3, "month")).toBe(1000);
	});
});

describe("suggest", () => {
	it("$500 salary: $4 a day, $6 fuel a week, $5 internet & phone a month", () => {
		const s = suggest(50000, [cost("food & daily things", 400, 1, "day"), cost("fuel", 600, 1, "week"), cost("internet & phone", 500, 1, "month")]);
		expect(s.totalMonthlyCents).toBe(15274); // $121.67 + $26.07 + $5.00
		expect(s.bufferCents).toBe(1527); // +10%
		expect(s.freeCents).toBe(33199); // $331.99 left
		expect(s.suggestedGoalCents).toBe(23000); // 70% = $232.39 -> $230
		expect(s.ruleGoalCents).toBe(10000); // 20% of $500
		expect(s.suggestedLimitCents).toBe(600); // $168.01 / 30.42 = $5.53 -> up to $6.00
	});

	it("suggests no saving when costs are more than the salary", () => {
		const s = suggest(10000, [cost("food & daily things", 400, 1, "day")]);
		expect(s.freeCents).toBeLessThan(0);
		expect(s.suggestedGoalCents).toBe(0);
	});

	it("labels frequencies", () => {
		expect(everyLabel({ count: 1, unit: "day" })).toBe("a day");
		expect(everyLabel({ count: 3, unit: "day" })).toBe("every 3 days");
	});
});
