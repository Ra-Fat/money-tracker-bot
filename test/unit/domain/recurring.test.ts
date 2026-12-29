import { describe, expect, it } from "vitest";
import { isDueOn, nextDueAfter, weekdayOf } from "../../../src/domain/recurring";

describe("recurring dates", () => {
	it("monthly on a day, moved to the last day in short months", () => {
		expect(isDueOn({ every: "month", day: 5 }, "2027-01-05")).toBe(true);
		expect(isDueOn({ every: "month", day: 5 }, "2027-01-06")).toBe(false);
		expect(isDueOn({ every: "month", day: 31 }, "2027-02-28")).toBe(true);
		expect(isDueOn({ every: "month", day: 31 }, "2027-03-30")).toBe(false);
		expect(isDueOn({ every: "month", day: 31 }, "2027-03-31")).toBe(true);
	});

	it("weekly on a weekday", () => {
		expect(weekdayOf("2026-12-29")).toBe(2);
		expect(isDueOn({ every: "week", day: 2 }, "2027-01-05")).toBe(true);
		expect(isDueOn({ every: "week", day: 2 }, "2027-01-06")).toBe(false);
	});

	it("next date after today", () => {
		expect(nextDueAfter({ every: "month", day: 29 }, "2026-12-29")).toBe("2027-01-29");
		expect(nextDueAfter({ every: "month", day: 30 }, "2027-01-31")).toBe("2027-02-28");
		expect(nextDueAfter({ every: "week", day: 2 }, "2026-12-29")).toBe("2027-01-05");
	});
});
