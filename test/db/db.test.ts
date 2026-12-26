import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
	clearConversation,
	deleteBatch,
	getConversation,
	getExpensesOn,
	getMonth,
	getSettings,
	hasLoggedOn,
	insertExpenses,
	markNoSpend,
	saveMonth,
	saveSettingsStatement,
	setConversation,
	totalsBetween,
	updateSetting,
	type NewExpense,
} from "../../src/db";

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

describe("settings", () => {
	it("is empty before setup, then saves and updates", async () => {
		expect(await getSettings(env.DB)).toBeNull();
		await saveSettingsStatement(
			env.DB,
			{ salaryCents: 50000, payday: 25, savingsGoalCents: 10000, dailyLimitCents: 1000, rielPerDollar: 4000 },
			NOW,
		).run();
		await updateSetting(env.DB, "rielPerDollar", 4100);
		expect(await getSettings(env.DB)).toEqual({
			salaryCents: 50000,
			payday: 25,
			savingsGoalCents: 10000,
			dailyLimitCents: 1000,
			rielPerDollar: 4100,
		});
	});
});

describe("months", () => {
	it("saves a month and updates its budget on conflict", async () => {
		const m = { periodStart: "2026-12-25", periodEnd: "2027-01-24", budgetCents: 30000, savingsGoalCents: 0, isFirst: true };
		await saveMonth(env.DB, m);
		await saveMonth(env.DB, { ...m, budgetCents: 35000 });
		expect(await getMonth(env.DB, "2026-12-25")).toEqual({ ...m, budgetCents: 35000 });
		expect(await getMonth(env.DB, "2027-01-25")).toBeNull();
	});
});

describe("expenses", () => {
	it("saves a batch, totals normal vs big, and undoes the whole batch", async () => {
		await insertExpenses(env.DB, [expense(), expense({ description: "shoes", currency: "USD", originalAmount: 2500, usdCents: 2500, isBig: true })], "b1");
		await insertExpenses(env.DB, [expense({ description: "coffee", currency: "USD", originalAmount: 150, usdCents: 150 })], "b2");

		expect(await totalsBetween(env.DB, "2026-12-26", "2026-12-26")).toEqual({ dailyCents: 350, bigCents: 2500 });
		expect((await getExpensesOn(env.DB, "2026-12-26")).map((e) => e.description)).toEqual(["lunch", "shoes", "coffee"]);

		expect(await deleteBatch(env.DB, "b1")).toBe(2);
		expect(await deleteBatch(env.DB, "b1")).toBe(0); // already undone
		expect(await totalsBetween(env.DB, "2026-12-26", "2026-12-26")).toEqual({ dailyCents: 150, bigCents: 0 });
	});

	it("keeps what you typed next to the converted cents", async () => {
		await insertExpenses(env.DB, [expense({ localDate: "2026-12-27" })], "b3");
		const [saved] = await getExpensesOn(env.DB, "2026-12-27");
		expect(saved).toMatchObject({ originalAmount: 8000, currency: "KHR", rielPerDollar: 4000, usdCents: 200, isBig: false });
	});

	it("rejects the whole batch if one row is invalid (transaction)", async () => {
		const bad = expense({ description: "bad", originalAmount: -5 }); // violates CHECK (original_amount > 0)
		await expect(insertExpenses(env.DB, [expense({ localDate: "2026-12-28" }), bad], "b4")).rejects.toThrow();
		expect(await getExpensesOn(env.DB, "2026-12-28")).toEqual([]);
	});
});

describe("logging and conversation", () => {
	it("counts a day as logged with an expense or 'Spent nothing'", async () => {
		expect(await hasLoggedOn(env.DB, "2026-12-29")).toBe(false);
		await markNoSpend(env.DB, "2026-12-29", NOW);
		await markNoSpend(env.DB, "2026-12-29", NOW); // tapping twice is fine
		expect(await hasLoggedOn(env.DB, "2026-12-29")).toBe(true);
	});

	it("stores and clears what the bot is waiting for", async () => {
		await setConversation(env.DB, { step: "setup:payday", data: { salaryCents: 50000 } }, NOW);
		expect(await getConversation(env.DB)).toEqual({ step: "setup:payday", data: { salaryCents: 50000 } });
		await clearConversation(env.DB);
		expect(await getConversation(env.DB)).toBeNull();
	});
});
