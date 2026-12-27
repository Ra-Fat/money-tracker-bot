import { describe, expect, it } from "vitest";
import { addDays } from "../../../src/domain/dates";
import { dailyLevel, monthNumbers, streakDays, toUsdCents, type DayRecord } from "../../../src/domain/money";

describe("toUsdCents", () => {
	it("keeps dollar amounts as they are (already cents)", () => {
		expect(toUsdCents(150, "USD", 4000)).toBe(150);
		expect(toUsdCents(150, "USD", 4100)).toBe(150); // the rate doesn't matter for USD
	});

	it("converts riel exactly when it divides evenly", () => {
		expect(toUsdCents(8000, "KHR", 4000)).toBe(200); // $2.00
		expect(toUsdCents(4000, "KHR", 4000)).toBe(100); // $1.00
		expect(toUsdCents(1000, "KHR", 4000)).toBe(25); // $0.25
	});

	it("rounds to the nearest cent, and exactly half rounds up", () => {
		expect(toUsdCents(1500, "KHR", 4000)).toBe(38); // 37.5   -> 38
		expect(toUsdCents(1499, "KHR", 4000)).toBe(37); // 37.475 -> 37
		expect(toUsdCents(100, "KHR", 4000)).toBe(3); //   2.5    -> 3
		expect(toUsdCents(4000, "KHR", 4100)).toBe(98); // 97.56  -> 98
	});

	it("tiny riel amounts can round to 0 cents", () => {
		expect(toUsdCents(1, "KHR", 4000)).toBe(0); // 0.025 cents
	});

	it("handles large amounts without losing precision", () => {
		expect(toUsdCents(10_000_000_000, "KHR", 4000)).toBe(250_000_000); // 10 billion riel = $2.5M
	});

	it("refuses a rate that isn't a positive whole number", () => {
		expect(() => toUsdCents(8000, "KHR", 0)).toThrow(/rate/);
		expect(() => toUsdCents(8000, "KHR", -4000)).toThrow(/rate/);
		expect(() => toUsdCents(8000, "KHR", 4000.5)).toThrow(/rate/);
	});
});

describe("dailyLevel", () => {
	it("is green under 75%, yellow from 75% to 100%, red over", () => {
		expect(dailyLevel(0, 1000)).toBe("green");
		expect(dailyLevel(749, 1000)).toBe("green");
		expect(dailyLevel(750, 1000)).toBe("yellow"); // exactly 75%
		expect(dailyLevel(1000, 1000)).toBe("yellow"); // exactly 100%
		expect(dailyLevel(1001, 1000)).toBe("red");
	});
});

describe("monthNumbers", () => {
	it("money to spend = budget − goal; saved = budget − spent", () => {
		expect(monthNumbers({ budgetCents: 50000, savingsGoalCents: 10000, spentCents: 15000 })).toEqual({
			spendableCents: 40000,
			leftToSpendCents: 25000,
			savedCents: 35000,
			overByCents: 0,
			goalMet: true,
		});
	});

	it("going over is allowed: it shows how far over and lowers savings", () => {
		const n = monthNumbers({ budgetCents: 50000, savingsGoalCents: 10000, spentCents: 45000 });
		expect(n.leftToSpendCents).toBe(-5000);
		expect(n.overByCents).toBe(5000);
		expect(n.savedCents).toBe(5000);
		expect(n.goalMet).toBe(false);
	});

	it("works with no savings goal", () => {
		const n = monthNumbers({ budgetCents: 50000, savingsGoalCents: 0, spentCents: 0 });
		expect(n.spendableCents).toBe(50000);
		expect(n.goalMet).toBe(true);
	});
});

describe("streakDays", () => {
	const prev = (d: string) => addDays(d, -1);
	const days = (entries: [string, DayRecord][]) => new Map(entries);

	it("counts consecutive logged days within the limit, ending today", () => {
		const map = days([
			["2026-12-26", { logged: true, dailySpentCents: 500 }],
			["2026-12-25", { logged: true, dailySpentCents: 0 }], // "Spent nothing" day
			["2026-12-24", { logged: true, dailySpentCents: 1000 }], // exactly the limit: ok
			["2026-12-23", { logged: true, dailySpentCents: 1500 }], // over: breaks
			["2026-12-22", { logged: true, dailySpentCents: 100 }],
		]);
		expect(streakDays("2026-12-26", 1000, map, prev)).toBe(3);
	});

	it("a day with nothing logged breaks the streak", () => {
		const map = days([
			["2026-12-26", { logged: true, dailySpentCents: 100 }],
			["2026-12-24", { logged: true, dailySpentCents: 100 }],
		]);
		expect(streakDays("2026-12-26", 1000, map, prev)).toBe(1);
	});

	it("is 0 when today is over the limit or not logged", () => {
		expect(streakDays("2026-12-26", 1000, days([["2026-12-26", { logged: true, dailySpentCents: 2000 }]]), prev)).toBe(0);
		expect(streakDays("2026-12-26", 1000, days([]), prev)).toBe(0);
	});
});
