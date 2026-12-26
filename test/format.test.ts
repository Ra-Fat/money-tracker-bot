import { describe, expect, it } from "vitest";
import { formatAmount, formatErrors, formatParsedReply } from "../src/format";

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

describe("formatParsedReply", () => {
	it("lists every expense on its own line and marks big ones", () => {
		const text = formatParsedReply([
			{ description: "lunch", amount: 8000, currency: "KHR", isBig: false },
			{ description: "coffee", amount: 150, currency: "USD", isBig: false },
			{ description: "shoes", amount: 2500, currency: "USD", isBig: true },
		]);
		expect(text).toBe(
			["Got it (not saved yet):", "• lunch — 8,000៛", "• coffee — $1.50", "• shoes — $25.00 (big)"].join("\n"),
		);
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
