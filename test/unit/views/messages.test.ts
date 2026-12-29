import { describe, expect, it } from "vitest";
import { formatAmount, formatErrors, formatExpenseLine, formatMonth, formatNightly, formatStatus, formatToday, prettyDate, usd } from "../../../src/views/messages";
import type { Snapshot } from "../../../src/services/ledger.service";
import { monthNumbers } from "../../../src/domain/money";

describe("formatAmount", () => {
	it("shows dollars from cents with exactly 2 decimals", () => {
		expect(formatAmount(150, "USD")).toBe("$1.50");
		expect(formatAmount(105, "USD")).toBe("$1.05");
		expect(formatAmount(5, "USD")).toBe("$0.05");
		expect(formatAmount(2500, "USD")).toBe("$25.00");
	});

	it("adds thousands separators", () => {
		expect(formatAmount(120000, "USD")).toBe("$1,200.00");
		expect(formatAmount(123456789, "USD")).toBe("$1,234,567.89");
		expect(formatAmount(8000, "KHR")).toBe("8,000៛");
		expect(formatAmount(1250000, "KHR")).toBe("1,250,000៛");
	});

	it("shows small riel amounts without a separator", () => {
		expect(formatAmount(500, "KHR")).toBe("500៛");
	});
});

function snapshot(overrides: Partial<Snapshot> = {}): Snapshot {
	return {
		date: "2026-12-26",
		dailySpentCents: 350,
		bigSpentCents: 0,
		dailyLimitCents: 1000,
		level: "green",
		month: { periodStart: "2026-12-25", periodEnd: "2027-01-24", budgetCents: 50000, savingsGoalCents: 10000, isFirst: false },
		monthSpentCents: 15000,
		monthBigCents: 0,
		numbers: monthNumbers({ budgetCents: 50000, savingsGoalCents: 10000, spentCents: 15000 }),
		daysLeft: 30,
		...overrides,
	};
}

describe("formatExpenseLine", () => {
	it("shows riel with its dollar value, and marks big ones", () => {
		expect(formatExpenseLine({ description: "lunch", originalAmount: 8000, currency: "KHR", usdCents: 200, isBig: false, category: "food" })).toBe(
			"🍚 lunch — 8,000៛ ($2.00)",
		);
		expect(formatExpenseLine({ description: "shoes", originalAmount: 2500, currency: "USD", usdCents: 2500, isBig: true, category: "shopping" })).toBe(
			"🛍 shoes — $25.00 (big)",
		);
	});
});

describe("formatStatus", () => {
	it("shows today, what's left, and the month", () => {
		expect(formatStatus(snapshot())).toBe(
			"🟢 Today: $3.50 of $10.00 · $6.50 left today\nThis month: $250.00 left to spend · 30 days left",
		);
	});

	it("shows big expenses separately and red when over the daily limit", () => {
		const text = formatStatus(snapshot({ dailySpentCents: 1200, level: "red", bigSpentCents: 2500, daysLeft: 1 }));
		expect(text).toContain("🔴 Today: $12.00 of $10.00 · $2.00 over today's limit");
		expect(text).toContain("Big today: $25.00 (month only)");
		expect(text).toContain("1 day left");
	});

	it("warns (but doesn't block) when the month is over budget", () => {
		const numbers = monthNumbers({ budgetCents: 50000, savingsGoalCents: 10000, spentCents: 45000 });
		const text = formatStatus(snapshot({ numbers }));
		expect(text).toContain("This month: $50.00 over your money to spend");
		expect(text).toContain("⚠️ Going over is OK, but it comes out of your savings (now $50.00).");
	});
});

describe("usd", () => {
	it("formats negative cents with a minus sign", () => {
		expect(usd(-150)).toBe("-$1.50");
	});
});

describe("formatErrors", () => {
	it("puts a ❌ in front of each error, one per line", () => {
		expect(formatErrors(["Line 2: bad", "Line 4: also bad"])).toBe(
			"❌ Line 2: bad\n❌ Line 4: also bad\n\nNothing was saved. Fix the lines and send the whole message again.",
		);
	});

	it("keeps a single error short", () => {
		expect(formatErrors(["No amount found"])).toBe("❌ No amount found");
	});
});

describe("prettyDate", () => {
	it("shows weekday, month and day", () => {
		expect(prettyDate("2026-12-26")).toBe("Sat, Dec 26");
	});
});

describe("formatToday", () => {
	it("says so when nothing is logged", () => {
		expect(formatToday([], snapshot({ dailySpentCents: 0 }))).toContain("Nothing logged today yet.");
	});

	it("lists today's expenses", () => {
		const text = formatToday(
			[{ id: 1, batchId: "b", localDate: "2026-12-26", createdAt: "", description: "lunch", originalAmount: 8000, currency: "KHR", rielPerDollar: 4000, usdCents: 200, isBig: false, category: "food" }],
			snapshot(),
		);
		expect(text.split("\n").slice(0, 2)).toEqual(["📅 Today, Sat, Dec 26", "🍚 lunch — 8,000៛ ($2.00)"]);
	});
});

describe("formatMonth", () => {
	it("shows the period, the money rules and a per-day amount", () => {
		const text = formatMonth(snapshot({ monthSpentCents: 15000, monthBigCents: 2500, daysLeft: 30 }));
		expect(text).toContain("📆 This month: Fri, Dec 25 – Sun, Jan 24");
		expect(text).toContain("Day 2 of 31 · 30 days left");
		expect(text).toContain("Money to spend: $400.00");
		expect(text).toContain("  • daily: $125.00");
		expect(text).toContain("  • big: $25.00");
		expect(text).toContain("Left to spend: $250.00 · about $8.33 a day");
		expect(text).toContain("Saved so far: $350.00 ✅ on track for your goal");
	});

	it("warns when over budget", () => {
		const numbers = monthNumbers({ budgetCents: 50000, savingsGoalCents: 10000, spentCents: 45000 });
		const text = formatMonth(snapshot({ numbers, monthSpentCents: 45000 }));
		expect(text).toContain("⚠️ $50.00 over your money to spend");
		expect(text).toContain("⚠️ below your goal");
	});
});

describe("formatNightly", () => {
	it("shows today, the streak, and the month on a normal day", () => {
		const text = formatNightly({ snapshot: snapshot(), streak: 3 });
		expect(text).toContain("🌙 Day summary, Sat, Dec 26");
		expect(text).toContain("🟢 Spent today: $3.50 of $10.00");
		expect(text).toContain("🔥 Streak: 3 days");
		expect(text).toContain("This month: $250.00 left to spend · 29 days to go");
		expect(text).toContain("💰 Saved so far this month: $350.00 (goal $100.00)");
		expect(text).not.toContain("Month result");
	});

	it("adds the month result and total saved on the last day", () => {
		const text = formatNightly({ snapshot: snapshot({ date: "2027-01-24", daysLeft: 1 }), streak: 0, totalSavedCents: 123400 });
		expect(text).toContain("🔥 Streak: 0 — start a new one tomorrow");
		expect(text).toContain("📊 Month result: Fri, Dec 25 – Sun, Jan 24");
		expect(text).toContain("Budget $500.00 · spent $150.00");
		expect(text).toContain("Saved $350.00 · ✅ goal of $100.00 reached!");
		expect(text).toContain("🏦 Total saved since you started: $1,234.00");
	});

	it("says how far short of the goal", () => {
		const numbers = monthNumbers({ budgetCents: 50000, savingsGoalCents: 10000, spentCents: 45000 });
		const text = formatNightly({ snapshot: snapshot({ date: "2027-01-24", daysLeft: 1, numbers, monthSpentCents: 45000 }), streak: 1 });
		expect(text).toContain("Saved $50.00 · ⚠️ $50.00 short of your $100.00 goal");
	});
});
