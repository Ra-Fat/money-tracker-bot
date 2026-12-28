import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { Database } from "../../src/db/database";
import type { Settings } from "../../src/models";
import { toNewExpenses } from "../../src/services/expense.service";
import { LedgerService } from "../../src/services/ledger.service";

const db = new Database(env.DB, 1);
const ledger = new LedgerService(db);

const settings: Settings = { salaryCents: 50000, payday: 25, savingsGoalCents: 10000, dailyLimitCents: 1000, rielPerDollar: 4000 };
const NOW = "2026-12-26T05:00:00.000Z";

function save(date: string, lines: { description: string; amount: number; currency: "USD" | "KHR"; isBig?: boolean }[], batch: string) {
	const rows = toNewExpenses(lines.map((l) => ({ ...l, isBig: l.isBig ?? false })), settings, date, NOW);
	return db.expenses.insertBatch(rows, batch);
}

describe("LedgerService.ensureMonth", () => {
	it("creates a new month from the settings (carry forward) only once", async () => {
		const m = await ledger.ensureMonth(settings, "2027-01-03");
		expect(m).toEqual({ periodStart: "2026-12-25", periodEnd: "2027-01-24", budgetCents: 50000, savingsGoalCents: 10000, isFirst: false });
		await db.months.save({ ...m, budgetCents: 60000 }); // e.g. you answered the payday question
		expect((await ledger.ensureMonth(settings, "2027-01-10")).budgetCents).toBe(60000);
		expect(await db.months.get("2027-01-25")).toBeNull();
	});
});

describe("LedgerService.snapshot", () => {
	it("converts riel, separates big expenses, and computes month numbers", async () => {
		await save("2027-02-01", [
			{ description: "lunch", amount: 8000, currency: "KHR" }, // $2.00
			{ description: "coffee", amount: 150, currency: "USD" }, // $1.50
			{ description: "shoes", amount: 2500, currency: "USD", isBig: true },
		], "s1");
		await save("2027-01-30", [{ description: "dinner", amount: 1000, currency: "USD" }], "s2"); // same month, earlier day

		const s = await ledger.snapshot(settings, "2027-02-01");
		expect(s.dailySpentCents).toBe(350);
		expect(s.bigSpentCents).toBe(2500);
		expect(s.level).toBe("green");
		expect(s.monthSpentCents).toBe(350 + 2500 + 1000);
		expect(s.numbers.leftToSpendCents).toBe(40000 - 3850);
		expect(s.daysLeft).toBe(24); // Feb 1 .. Feb 24
	});
});

describe("LedgerService.streak", () => {
	it("counts logged days within the limit, including 'Spent nothing' days", async () => {
		await save("2027-03-10", [{ description: "a", amount: 500, currency: "USD" }], "t1");
		await db.noSpend.mark("2027-03-09", NOW);
		await save("2027-03-08", [{ description: "b", amount: 900, currency: "USD" }], "t2");
		await save("2027-03-08", [{ description: "big tv", amount: 90000, currency: "USD", isBig: true }], "t3"); // big doesn't break it
		await save("2027-03-07", [{ description: "c", amount: 1500, currency: "USD" }], "t4"); // over the limit
		expect(await ledger.streak(settings, "2027-03-10")).toBe(3);
	});
});

describe("LedgerService.totalSaved", () => {
	it("adds up budget − spent over every month", async () => {
		await db.months.save({ periodStart: "2027-04-25", periodEnd: "2027-05-24", budgetCents: 30000, savingsGoalCents: 0, isFirst: true });
		await db.months.save({ periodStart: "2027-05-25", periodEnd: "2027-06-24", budgetCents: 50000, savingsGoalCents: 10000, isFirst: false });
		await save("2027-05-01", [{ description: "x", amount: 20000, currency: "USD" }], "u1");
		await save("2027-06-01", [{ description: "y", amount: 45000, currency: "USD" }], "u2");
		// Each test starts with a fresh, empty database (isolated storage), so
		// only these two months exist: (300 − 200) + (500 − 450) = $150.
		expect(await ledger.totalSaved()).toBe(15000);
	});
});
