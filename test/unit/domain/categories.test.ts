import { describe, expect, it } from "vitest";
import { guessCategory, isCategory } from "../../../src/domain/categories";

describe("guessCategory", () => {
	it.each([
		["lunch", "food"],
		["Bai sach chrouk", "food"],
		["coffee", "drinks"],
		["iced latte", "drinks"],
		["fuel", "transport"],
		["Grab home", "transport"],
		["shoes", "shopping"],
		["internet", "bills"],
		["phone case", "shopping"],
		["phone", "bills"],
		["water bill", "bills"],
		["water", "drinks"],
		["បាយ", "food"],
		["កាហ្វេ", "drinks"],
		["សាំង", "transport"],
		["something", "other"],
		["teacher gift", "shopping"],
	])("%s → %s", (description, category) => {
		expect(guessCategory(description)).toBe(category);
	});

	it("only matches whole words", () => {
		expect(guessCategory("steak")).toBe("other");
		expect(guessCategory("bigmac")).toBe("other");
	});

	it("isCategory", () => {
		expect(isCategory("food")).toBe(true);
		expect(isCategory("rent")).toBe(false);
	});
});
