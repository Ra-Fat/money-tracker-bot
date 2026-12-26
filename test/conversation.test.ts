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
