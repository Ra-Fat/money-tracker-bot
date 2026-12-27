import { describe, expect, it } from "vitest";
import {
	addDays,
	daysBetween,
	isDayBeforePayday,
	isPayday,
	paydayInMonth,
	periodFor,
	phnomPenhDate,
} from "../../../src/domain/dates";

describe("phnomPenhDate (UTC+7)", () => {
	it("moves to the next day 7 hours before UTC midnight", () => {
		// 23:30 UTC on Dec 25 = 6:30 AM on Dec 26 in Phnom Penh
		expect(phnomPenhDate(new Date("2026-12-25T23:30:00Z"))).toBe("2026-12-26");
		// 16:59 UTC = 23:59 Phnom Penh, still the same day
		expect(phnomPenhDate(new Date("2026-12-26T16:59:00Z"))).toBe("2026-12-26");
		// 17:00 UTC = midnight Phnom Penh, the next day
		expect(phnomPenhDate(new Date("2026-12-26T17:00:00Z"))).toBe("2026-12-27");
	});

	it("handles New Year's Eve and leap days", () => {
		expect(phnomPenhDate(new Date("2026-12-31T17:00:00Z"))).toBe("2027-01-01");
		expect(phnomPenhDate(new Date("2028-02-28T18:00:00Z"))).toBe("2028-02-29");
	});
});

describe("addDays / daysBetween", () => {
	it("crosses month and year boundaries", () => {
		expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
		expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
		expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
	});

	it("counts days inclusively", () => {
		expect(daysBetween("2026-12-26", "2026-12-26")).toBe(1);
		expect(daysBetween("2026-12-25", "2027-01-24")).toBe(31);
	});
});

describe("paydayInMonth", () => {
	it("uses the payday, or the last day of a shorter month", () => {
		expect(paydayInMonth(2026, 12, 25)).toBe("2026-12-25");
		expect(paydayInMonth(2027, 2, 31)).toBe("2027-02-28");
		expect(paydayInMonth(2028, 2, 30)).toBe("2028-02-29");
		expect(paydayInMonth(2027, 4, 31)).toBe("2027-04-30");
	});
});

describe("periodFor (payday to the day before the next payday)", () => {
	it("on or after payday: this month's payday to the day before next month's", () => {
		expect(periodFor("2026-12-25", 25)).toEqual({ start: "2026-12-25", end: "2027-01-24" });
		expect(periodFor("2026-12-31", 25)).toEqual({ start: "2026-12-25", end: "2027-01-24" });
	});

	it("before payday: last month's payday to the day before this month's", () => {
		expect(periodFor("2026-12-24", 25)).toEqual({ start: "2026-11-25", end: "2026-12-24" });
		expect(periodFor("2027-01-01", 25)).toEqual({ start: "2026-12-25", end: "2027-01-24" });
	});

	it("payday 1 means calendar months", () => {
		expect(periodFor("2027-02-15", 1)).toEqual({ start: "2027-02-01", end: "2027-02-28" });
	});

	it("payday 31 follows short months", () => {
		expect(periodFor("2027-02-28", 31)).toEqual({ start: "2027-02-28", end: "2027-03-30" });
		expect(periodFor("2027-02-27", 31)).toEqual({ start: "2027-01-31", end: "2027-02-27" });
	});
});

describe("isPayday / isDayBeforePayday", () => {
	it("knows payday and the day before", () => {
		expect(isPayday("2026-12-25", 25)).toBe(true);
		expect(isPayday("2026-12-24", 25)).toBe(false);
		expect(isDayBeforePayday("2026-12-24", 25)).toBe(true);
		expect(isPayday("2027-02-28", 31)).toBe(true);
		expect(isDayBeforePayday("2027-02-27", 31)).toBe(true);
	});
});
