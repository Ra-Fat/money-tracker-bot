import { describe, expect, it } from "vitest";
import { answer, looksLikeAnswer, ordinal, question, type Data, type Step } from "../src/conversation";

// Feeds answers one by one, like you typing them, and returns the final data.
function run(start: Step, answers: string[], data: Data = {}) {
	let step: Step | null = start;
	for (const text of answers) {
		if (!step) throw new Error("finished too early");
		const r = answer(step, data, text);
		if (!r.ok) throw new Error(`"${text}" at ${step}: ${r.error}`);
		data = r.data;
		step = r.next;
	}
	return { step, data };
}

describe("setup questions", () => {
	it("walks through all 5 questions and collects the answers", () => {
		const { step, data } = run("setup:salary", ["500", "25", "100", "10", "300"]);
		expect(step).toBeNull(); // finished
		expect(data).toEqual({ salaryCents: 50000, payday: 25, savingsGoalCents: 10000, dailyLimitCents: 1000, leftCents: 30000 });
	});

	it("accepts riel answers (at 4,000៛ = $1) and Skip for the goal", () => {
		const { data } = run("setup:salary", ["2,000,000r", "1", "skip", "40,000r", "0"]);
		expect(data).toEqual({ salaryCents: 50000, payday: 1, savingsGoalCents: 0, dailyLimitCents: 1000, leftCents: 0 });
	});

	it("rejects bad answers and stays on the same question", () => {
		expect(answer("setup:salary", {}, "a lot")).toMatchObject({ ok: false });
		expect(answer("setup:salary", {}, "0")).toMatchObject({ ok: false });
		expect(answer("setup:payday", {}, "32")).toMatchObject({ ok: false });
		expect(answer("setup:payday", {}, "2.5")).toMatchObject({ ok: false });
		expect(answer("setup:goal", { salaryCents: 50000 }, "600")).toMatchObject({ ok: false, error: expect.stringMatching(/more than your salary/) });
		expect(answer("setup:limit", {}, "0")).toMatchObject({ ok: false });
	});

	it("the last question names the next payday date", () => {
		expect(question("setup:left", { payday: 25 }, "2026-12-26").text).toContain("2027-01-25");
		expect(question("setup:left", { payday: 25 }, "2026-12-20").text).toContain("2026-12-25");
	});
});

describe("payday questions", () => {
	const current = { currentSalaryCents: 50000, currentGoalCents: 10000 };

	it("'same' keeps last month's salary and goal", () => {
		const { step, data } = run("payday:salary", ["same", "same"], current);
		expect(step).toBeNull();
		expect(data).toMatchObject({ salaryCents: 50000, savingsGoalCents: 10000 });
	});

	it("accepts a new salary and goal, or no saving", () => {
		expect(run("payday:salary", ["600", "150"], current).data).toMatchObject({ salaryCents: 60000, savingsGoalCents: 15000 });
		expect(run("payday:salary", ["600", "skip"], current).data).toMatchObject({ savingsGoalCents: 0 });
	});

	it("won't keep a goal that is bigger than the new salary", () => {
		const afterSalary = run("payday:salary", ["50"], current).data;
		expect(answer("payday:goal", afterSalary, "same")).toMatchObject({ ok: false });
	});

	it("shows the current values on the buttons", () => {
		expect(question("payday:salary", current, "2027-01-25").buttons).toEqual([["Same ($500.00)", "same"]]);
	});
});

describe("helpers", () => {
	it("looksLikeAnswer: amounts and keywords yes, expenses no", () => {
		expect(looksLikeAnswer("600")).toBe(true);
		expect(looksLikeAnswer("same")).toBe(true);
		expect(looksLikeAnswer("lunch 3")).toBe(false);
	});

	it("ordinal", () => {
		expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 25, 31].map(ordinal)).toEqual([
			"1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "25th", "31st",
		]);
	});
});

describe("Help me decide (savings suggestion in setup), one cost at a time", () => {
	// Feeds answers in order and returns the final result.
	function walk(step: Step, data: Data, answers: string[]) {
		let r: ReturnType<typeof answer> = { ok: true, data, next: step };
		for (const a of answers) {
			if (!r.ok || !r.next) throw new Error(`stopped before "${a}"`);
			r = answer(r.next, r.data, a);
			if (!r.ok) throw new Error(r.error);
		}
		return r;
	}

	it("asks what -> how much -> how often for each cost, then suggests", () => {
		const start = answer("setup:goal", { salaryCents: 50000, payday: 25 }, "suggest");
		expect(start).toMatchObject({ ok: true, next: "setup:costs" });
		if (!start.ok) return;
		expect(question("setup:costs", start.data, "2026-12-26").text).toContain("Cost 1: what do you spend on regularly?");

		const afterName = answer("setup:costs", start.data, "food");
		if (!afterName.ok) throw new Error(afterName.error);
		expect(question("setup:costs", afterName.data, "2026-12-26").text).toContain("How much do you pay for food each time?");

		const afterAmount = answer("setup:costs", afterName.data, "4");
		if (!afterAmount.ok) throw new Error(afterAmount.error);
		const often = question("setup:costs", afterAmount.data, "2026-12-26");
		expect(often.text).toContain("How often do you pay $4.00 for food?");
		expect(often.buttons?.map((b) => b[1])).toEqual(["1 day", "2 days", "3 days", "1 week", "1 month"]);

		const afterEvery = answer("setup:costs", afterAmount.data, "1 day");
		if (!afterEvery.ok) throw new Error(afterEvery.error);
		const next = question("setup:costs", afterEvery.data, "2026-12-26");
		expect(next.text).toContain("✅ Added food: $4.00 a day ≈ $121.67 a month");
		expect(next.text).toContain("Cost 2:");
		expect(next.buttons?.map((b) => b[1])).toEqual(["fuel", "internet", "phone", "done"]); // food already used

		const r = walk("setup:costs", afterEvery.data, ["internet", "1", "every week", "fuel", "2.5", "3 days", "done"]);
		if (!r.ok) return;
		expect(r.next).toBe("setup:goal");
		expect(r.data).toMatchObject({ suggestedGoalCents: 23000, suggestedLimitCents: 850, payday: 25 });
		const q = question("setup:goal", r.data, "2026-12-26");
		expect(q.text).toContain("✅ Suggested savings goal: $230.00");
		expect(q.buttons).toEqual([
			["Save $230.00 (suggested)", "230"],
			["Save $100.00 (20% rule)", "100"],
			["Skip (no savings goal)", "skip"],
		]);
		const afterGoal = answer("setup:goal", r.data, "230");
		if (!afterGoal.ok) throw new Error(afterGoal.error);
		expect(question("setup:limit", afterGoal.data, "2026-12-26").buttons).toEqual([["Use $8.50 a day (suggested)", "8.5"]]);
	});

	it("explains mistakes and stays on the same small question", () => {
		const d = { salaryCents: 50000, costName: "food", costPart: "amount" };
		expect(answer("setup:costs", d, "a lot")).toMatchObject({ ok: false, error: expect.stringMatching(/just the amount/) });
		expect(answer("setup:costs", { ...d, costPart: "every", costAmountCents: 400 }, "sometimes")).toMatchObject({ ok: false, error: expect.stringMatching(/How often/) });
		expect(answer("setup:costs", { salaryCents: 50000 }, "done")).toMatchObject({ ok: false, error: expect.stringMatching(/at least one/) });
	});

	it("Never mind goes back to question 3; a full line still works as a shortcut", () => {
		expect(answer("setup:costs", { salaryCents: 50000, payday: 25 }, "back")).toMatchObject({ ok: true, next: "setup:goal" });
		const r = answer("setup:costs", { salaryCents: 50000 }, "fuel 2.5 every 3 days");
		expect(r.ok && r.data.lastAdded).toContain("✅ Added fuel: $2.50 every 3 days");
	});
});
