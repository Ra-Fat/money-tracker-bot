import { describe, expect, it } from "vitest";
import { parseAmount, parseLine, parseMessage } from "../../../src/domain/parse";

function ok(text: string) {
	const result = parseLine(text);
	if (!result.ok) throw new Error(`expected "${text}" to parse, got error: ${result.error}`);
	return result.expense;
}

function fail(text: string) {
	const result = parseLine(text);
	if (result.ok) throw new Error(`expected "${text}" to fail, got ${JSON.stringify(result.expense)}`);
	return result.error;
}

describe("parseLine: dollars (no currency = USD)", () => {
	it("reads a whole dollar amount as cents", () => {
		expect(ok("lunch 3")).toEqual({ description: "lunch", amount: 300, currency: "USD", isBig: false });
	});

	it("reads decimals as exact cents, without floating point errors", () => {
		expect(ok("coffee 1.5").amount).toBe(150);
		expect(ok("coffee 1.05").amount).toBe(105);
		expect(ok("snack 0.1").amount).toBe(10);
		expect(ok("gum 0.29").amount).toBe(29);
	});

	it("accepts a $ before or after the number", () => {
		expect(ok("coffee $1.5").amount).toBe(150);
		expect(ok("coffee 1.5$").amount).toBe(150);
		expect(ok("coffee 2 $").currency).toBe("USD");
	});

	it("rejects more than 2 decimals", () => {
		expect(fail("coffee 1.555")).toMatch(/2 decimals/);
	});
});

describe("parseLine: riel", () => {
	it("reads r, riel and ៛ as KHR (whole riel, no cents)", () => {
		expect(ok("lunch 8000r")).toEqual({ description: "lunch", amount: 8000, currency: "KHR", isBig: false });
		expect(ok("lunch 8000 r").currency).toBe("KHR");
		expect(ok("lunch 8000riel").currency).toBe("KHR");
		expect(ok("lunch 8000៛").currency).toBe("KHR");
		expect(ok("lunch 8000R").currency).toBe("KHR");
	});

	it("accepts thousands separators", () => {
		expect(ok("lunch 8,000r").amount).toBe(8000);
		expect(ok("phone 1,250,000r").amount).toBe(1250000);
		expect(ok("bag 1,200").amount).toBe(120000);
	});

	it("rejects decimals in riel", () => {
		expect(fail("lunch 8000.5r")).toMatch(/riel/i);
	});

	it("rejects mixing $ and riel", () => {
		expect(fail("lunch $8000r")).toMatch(/both/i);
	});
});

describe("parseLine: big expenses", () => {
	it("marks lines starting with 'big' and removes the word from the description", () => {
		expect(ok("big shoes 25")).toEqual({ description: "shoes", amount: 2500, currency: "USD", isBig: true });
		expect(ok("BIG new phone 1,250,000r").isBig).toBe(true);
	});

	it("does not treat words that merely start with 'big' as big", () => {
		expect(ok("bigmac 5").isBig).toBe(false);
	});

	it("needs a description after 'big'", () => {
		expect(fail("big 25")).toMatch(/what/i);
	});
});

describe("parseLine: descriptions and spacing", () => {
	it("keeps multi-word descriptions and trims extra spaces", () => {
		expect(ok("  iced   latte   2.25  ").description).toBe("iced latte");
	});

	it("allows numbers inside the description; the LAST number is the amount", () => {
		expect(ok("7eleven snack 1.2")).toMatchObject({ description: "7eleven snack", amount: 120 });
	});
});

describe("parseLine: errors", () => {
	it("needs an amount", () => {
		expect(fail("hello")).toMatch(/amount/i);
		expect(fail("")).toMatch(/amount/i);
	});

	it("needs a description", () => {
		expect(fail("5")).toMatch(/what/i);
		expect(fail("$5")).toMatch(/what/i);
	});

	it("rejects zero", () => {
		expect(fail("water 0")).toMatch(/more than 0/);
		expect(fail("water 0.00")).toMatch(/more than 0/);
	});

	it("rejects amounts that are too large to be real", () => {
		expect(fail("car 99999999999")).toMatch(/too large/i);
	});
});

describe("parseMessage: several lines (all or nothing)", () => {
	it("reads every line into its own expense, in order", () => {
		const result = parseMessage("lunch 8000r\ncoffee 1.5\nbig shoes 25");
		expect(result).toEqual({
			ok: true,
			expenses: [
				{ description: "lunch", amount: 8000, currency: "KHR", isBig: false },
				{ description: "coffee", amount: 150, currency: "USD", isBig: false },
				{ description: "shoes", amount: 2500, currency: "USD", isBig: true },
			],
		});
	});

	it("works with a single line", () => {
		expect(parseMessage("coffee 1.5")).toEqual({
			ok: true,
			expenses: [{ description: "coffee", amount: 150, currency: "USD", isBig: false }],
		});
	});

	it("skips empty lines and handles Windows line endings", () => {
		const result = parseMessage("\nlunch 8000r\r\n\r\n   \ncoffee 1.5\n");
		expect(result.ok && result.expenses.length).toBe(2);
	});

	it("returns NO expenses if any line is wrong, and names every bad line", () => {
		const result = parseMessage("lunch 8000r\ncofee\nbig shoes 25\nwater 0");
		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.errors).toHaveLength(2);
		expect(result.errors[0]).toMatch(/^Line 2: .*amount/i);
		expect(result.errors[1]).toMatch(/^Line 4: .*more than 0/);
	});

	it("counts line numbers as you see them, including empty lines", () => {
		const result = parseMessage("lunch 8000r\n\ncofee");
		expect(!result.ok && result.errors[0]).toMatch(/^Line 3:/);
	});

	it("does not add a line number when the message has only one line", () => {
		const result = parseMessage("hello");
		expect(!result.ok && result.errors[0]).toMatch(/^No amount found/);
	});

	it("rejects an empty message", () => {
		const result = parseMessage("  \n \n");
		expect(!result.ok && result.errors[0]).toMatch(/example/i);
	});

	it("rejects messages with too many lines", () => {
		const result = parseMessage(Array.from({ length: 51 }, () => "tea 1").join("\n"));
		expect(!result.ok && result.errors[0]).toMatch(/at most 50/);
	});
});

describe("parseAmount: answers that are only an amount", () => {
	it("reads dollars and riel", () => {
		expect(parseAmount("500")).toEqual({ ok: true, amount: 50000, currency: "USD" });
		expect(parseAmount("$12.5")).toEqual({ ok: true, amount: 1250, currency: "USD" });
		expect(parseAmount(" 2,000,000r ")).toEqual({ ok: true, amount: 2000000, currency: "KHR" });
	});

	it("rejects text and zero, unless zero is allowed", () => {
		expect(parseAmount("lunch 5").ok).toBe(false);
		expect(parseAmount("abc").ok).toBe(false);
		expect(parseAmount("0").ok).toBe(false);
		expect(parseAmount("0", true)).toEqual({ ok: true, amount: 0, currency: "USD" });
	});
});

describe("forgotten riel check", () => {
	it("flags a plain number of 1,000 or more with no currency", async () => {
		const { maybeForgotRiel } = await import("../../../src/domain/parse");
		expect(maybeForgotRiel("lunch 8000")).toBe(true);
		expect(maybeForgotRiel("lunch 8,000")).toBe(true);
		expect(maybeForgotRiel("8000")).toBe(true);
		expect(maybeForgotRiel("lunch 8000r")).toBe(false);
		expect(maybeForgotRiel("laptop $1200")).toBe(false);
		expect(maybeForgotRiel("laptop 1200$")).toBe(false);
		expect(maybeForgotRiel("coffee 1.5")).toBe(false);
		expect(maybeForgotRiel("shoes 25")).toBe(false);
		expect(maybeForgotRiel("bag 999.50")).toBe(false);
	});

	it("adds r or $ only to the lines that need it", async () => {
		const { withCurrency, linesNeedingCurrency } = await import("../../../src/domain/parse");
		const text = "lunch 8000\ncoffee 1.5\nfuel 10000";
		expect(linesNeedingCurrency(text)).toEqual(["lunch 8000", "fuel 10000"]);
		expect(withCurrency(text, "KHR")).toBe("lunch 8000r\ncoffee 1.5\nfuel 10000r");
		expect(withCurrency(text, "USD")).toBe("lunch 8000$\ncoffee 1.5\nfuel 10000$");
	});
});
