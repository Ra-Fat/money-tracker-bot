import { describe, expect, it } from "vitest";
import { everyLabel, parseCostLine, parseCosts, suggest } from "../src/suggest";

const RATE = 4000;
function cost(text: string) {
	const r = parseCostLine(text, RATE);
	if (!r.ok) throw new Error(r.error);
	return r.cost;
}

describe("parseCostLine: how often", () => {
	it("reads a day / a week / every N days / a month", () => {
		expect(cost("food 4 a day").every).toEqual({ count: 1, unit: "day" });
		expect(cost("internet 1 a week").every).toEqual({ count: 1, unit: "week" });
		expect(cost("fuel 2.5 every 3 days").every).toEqual({ count: 3, unit: "day" });
		expect(cost("fuel 2.5 for 3 days").every).toEqual({ count: 3, unit: "day" });
		expect(cost("phone 5 a month").every).toEqual({ count: 1, unit: "month" });
		expect(cost("gym 10 every 2 weeks").every).toEqual({ count: 2, unit: "week" });
	});

	it("reads daily / weekly / monthly and /day", () => {
		expect(cost("food 4 daily").every).toEqual({ count: 1, unit: "day" });
		expect(cost("internet 1 weekly").every).toEqual({ count: 1, unit: "week" });
		expect(cost("phone 5 monthly").every).toEqual({ count: 1, unit: "month" });
		expect(cost("food 4/day").every).toEqual({ count: 1, unit: "day" });
		expect(cost("coffee 4000r per day")).toMatchObject({ amountCents: 100, every: { count: 1, unit: "day" } });
	});

	it("needs a frequency and an amount", () => {
		expect(parseCostLine("food 4", RATE)).toMatchObject({ ok: false, error: expect.stringMatching(/How often/) });
		expect(parseCostLine("food a day", RATE)).toMatchObject({ ok: false });
	});
});

describe("monthly cost (average month = 365/12 days)", () => {
	it("converts each frequency to a month", () => {
		expect(cost("food 4 a day").monthlyCents).toBe(12167); // 4 × 30.42
		expect(cost("internet 1 a week").monthlyCents).toBe(435); // 1 × 4.35 weeks
		expect(cost("fuel 2.5 every 3 days").monthlyCents).toBe(2535); // 2.5 × 10.14
		expect(cost("phone 5 a month").monthlyCents).toBe(500);
		expect(cost("insurance 30 every 3 months").monthlyCents).toBe(1000);
	});
});

describe("parseCosts", () => {
	it("reads several lines, all or nothing", () => {
		const ok = parseCosts("food 4 a day\ninternet 1 a week\nfuel 2.5 every 3 days", RATE);
		expect(ok.ok && ok.costs.length).toBe(3);
		const bad = parseCosts("food 4 a day\nfuel 2.5", RATE);
		expect(!bad.ok && bad.errors[0]).toMatch(/^Cost 2:/);
	});

	it("also accepts commas on one line (what you sent), keeping 20,000r whole", () => {
		const r = parseCosts("food 4 a day , internet 1 a week , fuel 2.5 every 3 days ,", RATE);
		expect(r.ok && r.costs.map((c) => c.description)).toEqual(["food", "internet", "fuel"]);
		const riel = parseCosts("phone 20,000r a month; food 4 a day", RATE);
		expect(riel.ok && riel.costs.map((c) => c.amountCents)).toEqual([500, 400]);
	});
});

describe("suggest", () => {
	it("your example: $500 salary, food, internet and fuel", () => {
		const costs = ["food 4 a day", "internet 1 a week", "fuel 2.5 every 3 days"].map(cost);
		const s = suggest(50000, costs);
		expect(s.totalMonthlyCents).toBe(15137); // $151.37
		expect(s.bufferCents).toBe(1514); // +10%
		expect(s.freeCents).toBe(33349); // $333.49 left
		expect(s.suggestedGoalCents).toBe(23000); // 70% = $233.44 -> $230
		expect(s.ruleGoalCents).toBe(10000); // 20% of $500
		expect(s.suggestedLimitCents).toBe(850); // ($500 − $230) / 30.42 = $8.87 -> $8.50
	});

	it("suggests no saving when costs are more than the salary", () => {
		const s = suggest(10000, [cost("food 4 a day")]);
		expect(s.freeCents).toBeLessThan(0);
		expect(s.suggestedGoalCents).toBe(0);
	});

	it("labels frequencies", () => {
		expect(everyLabel({ count: 1, unit: "day" })).toBe("a day");
		expect(everyLabel({ count: 3, unit: "day" })).toBe("every 3 days");
	});
});
