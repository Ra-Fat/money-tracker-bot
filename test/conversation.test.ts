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

describe("Help me decide (savings suggestion in setup)", () => {
	it("goes to the costs question, then back to question 3 showing the suggestion", () => {
		let r = answer("setup:goal", { salaryCents: 50000 }, "suggest");
		expect(r).toMatchObject({ ok: true, next: "setup:costs" });
		r = answer("setup:costs", { salaryCents: 50000 }, "food 4 a day\ninternet 1 a week\nfuel 2.5 every 3 days");
		if (!r.ok) throw new Error(r.error);
		expect(r.next).toBe("setup:goal");
		expect(r.data).toMatchObject({ suggestedGoalCents: 23000, suggestedLimitCents: 850 });

		const q = question("setup:goal", r.data, "2026-12-26");
		expect(q.text).toContain("✅ Suggested savings goal: $230.00");
		expect(q.buttons).toEqual([
			["Save $230.00 (suggested)", "230"],
			["Save $100.00 (20% rule)", "100"],
			["Skip (no savings goal)", "skip"],
		]);

		// Tap "Save $230" -> the limit question offers the suggested limit.
		const afterGoal = answer("setup:goal", r.data, "230");
		if (!afterGoal.ok) throw new Error(afterGoal.error);
		expect(question("setup:limit", afterGoal.data, "2026-12-26").buttons).toEqual([["Use $8.50 a day (suggested)", "8.5"]]);
	});

	it("shows cost errors and stays on the costs question", () => {
		expect(answer("setup:costs", { salaryCents: 50000 }, "food 4")).toMatchObject({ ok: false, error: expect.stringMatching(/How often/) });
	});
});
