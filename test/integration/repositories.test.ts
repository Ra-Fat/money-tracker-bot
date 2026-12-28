import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { Database } from "../../src/db/database";
import type { NewExpense } from "../../src/models";

const db = new Database(env.DB, 1);

const NOW = "2026-12-26T05:00:00.000Z";

function expense(overrides: Partial<NewExpense> = {}): NewExpense {
	return {
		localDate: "2026-12-26",
		createdAt: NOW,
		description: "lunch",
		originalAmount: 8000,
		currency: "KHR",
		rielPerDollar: 4000,
		usdCents: 200,
		isBig: false,
		...overrides,
	};
}

describe("SettingsRepository", () => {
	it("is empty before setup, then saves and updates", async () => {
		expect(await db.settings.get()).toBeNull();
		await db.settings.saveStatement(
			{ salaryCents: 50000, payday: 25, savingsGoalCents: 10000, dailyLimitCents: 1000, rielPerDollar: 4000 },
			NOW,
		).run();
		await db.settings.update("rielPerDollar", 4100);
		expect(await db.settings.get()).toEqual({
			salaryCents: 50000,
			payday: 25,
			savingsGoalCents: 10000,
			dailyLimitCents: 1000,
			rielPerDollar: 4100,
		});
	});
});

describe("MonthRepository", () => {
	it("saves a month and updates its budget on conflict", async () => {
		const m = { periodStart: "2026-12-25", periodEnd: "2027-01-24", budgetCents: 30000, savingsGoalCents: 0, isFirst: true };
		await db.months.save(m);
		await db.months.save({ ...m, budgetCents: 35000 });
		expect(await db.months.get("2026-12-25")).toEqual({ ...m, budgetCents: 35000 });
		expect(await db.months.get("2027-01-25")).toBeNull();
	});
});

describe("ExpenseRepository", () => {
	it("saves a batch, totals normal vs big, and undoes the whole batch", async () => {
		await db.expenses.insertBatch([expense(), expense({ description: "shoes", currency: "USD", originalAmount: 2500, usdCents: 2500, isBig: true })], "b1");
		await db.expenses.insertBatch([expense({ description: "coffee", currency: "USD", originalAmount: 150, usdCents: 150 })], "b2");

		expect(await db.expenses.totalsBetween("2026-12-26", "2026-12-26")).toEqual({ dailyCents: 350, bigCents: 2500 });
		expect((await db.expenses.listOn("2026-12-26")).map((e) => e.description)).toEqual(["lunch", "shoes", "coffee"]);

		expect(await db.expenses.deleteBatch("b1")).toBe(2);
		expect(await db.expenses.deleteBatch("b1")).toBe(0); // already undone
		expect(await db.expenses.totalsBetween("2026-12-26", "2026-12-26")).toEqual({ dailyCents: 150, bigCents: 0 });
	});

	it("keeps what you typed next to the converted cents", async () => {
		await db.expenses.insertBatch([expense({ localDate: "2026-12-27" })], "b3");
		const [saved] = await db.expenses.listOn("2026-12-27");
		expect(saved).toMatchObject({ originalAmount: 8000, currency: "KHR", rielPerDollar: 4000, usdCents: 200, isBig: false });
	});

	it("rejects the whole batch if one row is invalid (transaction)", async () => {
		const bad = expense({ description: "bad", originalAmount: -5 }); // violates CHECK (original_amount > 0)
		await expect(db.expenses.insertBatch([expense({ localDate: "2026-12-28" }), bad], "b4")).rejects.toThrow();
		expect(await db.expenses.listOn("2026-12-28")).toEqual([]);
	});
});

describe("NoSpendRepository and ConversationRepository", () => {
	it("counts a day as logged with an expense or 'Spent nothing'", async () => {
		expect(await db.noSpend.hasLoggedOn("2026-12-29")).toBe(false);
		await db.noSpend.mark("2026-12-29", NOW);
		await db.noSpend.mark("2026-12-29", NOW); // tapping twice is fine
		expect(await db.noSpend.hasLoggedOn("2026-12-29")).toBe(true);
	});

	it("stores and clears what the bot is waiting for", async () => {
		await db.conversation.set({ step: "setup:payday", data: { salaryCents: 50000 } }, NOW);
		expect(await db.conversation.get()).toEqual({ step: "setup:payday", data: { salaryCents: 50000 } });
		await db.conversation.clear();
		expect(await db.conversation.get()).toBeNull();
	});
});
