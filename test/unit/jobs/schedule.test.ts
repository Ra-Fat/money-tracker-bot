import { describe, expect, it } from "vitest";
import { dueJobs } from "../../../src/jobs/schedule";

const at = (iso: string) => Date.parse(iso);

describe("dueJobs", () => {
	it("is empty most of the day", () => {
		expect(dueJobs(at("2026-12-26T05:00:00Z"))).toEqual([]);
	});

	it("starts each job at its time and keeps it due for 60 minutes", () => {
		expect(dueJobs(at("2026-12-26T14:00:00Z"))).toEqual([{ job: "reminder", forDate: "2026-12-26" }]);
		expect(dueJobs(at("2026-12-26T14:59:00Z"))).toEqual([{ job: "reminder", forDate: "2026-12-26" }]);
		expect(dueJobs(at("2026-12-26T15:00:00Z"))).toEqual([]);
		expect(dueJobs(at("2026-12-26T13:59:00Z"))).toEqual([]);
	});

	it("keeps the 11:59 PM summary on the day that ended, even after midnight", () => {
		// 16:59 UTC = 23:59 Phnom Penh on Dec 26; 17:30 UTC is already Dec 27 there.
		expect(dueJobs(at("2026-12-26T16:59:00Z"))).toEqual([{ job: "nightly", forDate: "2026-12-26" }]);
		expect(dueJobs(at("2026-12-26T17:30:00Z"))).toEqual([{ job: "nightly", forDate: "2026-12-26" }]);
	});

	it("handles a window that starts the UTC day before (payday at 01:00 UTC)", () => {
		expect(dueJobs(at("2027-01-25T01:00:00Z"))).toEqual([{ job: "payday", forDate: "2027-01-25" }]);
		expect(dueJobs(at("2027-01-25T01:45:00Z"))).toEqual([{ job: "payday", forDate: "2027-01-25" }]);
	});
});
