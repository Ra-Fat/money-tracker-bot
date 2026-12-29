import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { prettyDate, tr } from "../../../src/i18n";
import { KM } from "../../../src/i18n/km";
import { parseLine } from "../../../src/domain/parse";

function files(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith(".ts") ? [join(dir, e.name)] : [],
	);
}

function englishTexts(): string[] {
	const keys = new Set<string>();
	for (const f of files("src")) {
		const s = readFileSync(f, "utf8");
		for (const m of s.matchAll(/\btr\(\s*[\w.]+\s*,\s*"((?:[^"\\]|\\.)*)"/g)) keys.add(JSON.parse(`"${m[1]}"`));
		for (const m of s.matchAll(/\bfail\(\s*"((?:[^"\\]|\\.)*)"/g)) keys.add(JSON.parse(`"${m[1]}"`));
		for (const m of s.matchAll(/\bfail\(\s*'((?:[^'\\]|\\.)*)'/g)) keys.add(m[1]!.replace(/\\'/g, "'"));
	}
	return [...keys];
}

describe("Khmer translations", () => {
	it("every text the bot can send has a Khmer version", () => {
		const texts = englishTexts();
		expect(texts.length).toBeGreaterThan(150);
		expect(texts.filter((t) => !(t in KM))).toEqual([]);
	});

	it("only buttons have icons, message text has none", () => {
		const buttons = ["➕ Add a regular cost", "↩️ Never mind", "💡 Help me decide", "↩️ Undo", "🙌 Spent nothing today"];
		const icon = /\p{Extended_Pictographic}/u;
		const withIcon = Object.entries(KM).filter(([en, km]) => icon.test(en) || icon.test(km));
		expect(withIcon.map(([en]) => en).sort()).toEqual([...buttons].sort());
	});

	it("keeps every {n} placeholder", () => {
		const broken = Object.entries(KM).filter(([en, km]) => {
			const need = en.match(/\{\d\}/g) ?? [];
			return need.some((p) => !km.includes(p));
		});
		expect(broken).toEqual([]);
	});

	it("fills placeholders and falls back to English", () => {
		expect(tr("km", "Daily limit: {0}", "$4.00")).toBe("កម្រិតចាយប្រចាំថ្ងៃ៖ $4.00");
		expect(tr("en", "Daily limit: {0}", "$4.00")).toBe("Daily limit: $4.00");
		expect(tr("km", "not translated {0}", 1)).toBe("not translated 1");
	});

	it("shows dates with Khmer day and month names", () => {
		expect(prettyDate("2026-12-26", "en")).toBe("Sat, Dec 26");
		expect(prettyDate("2026-12-26", "km")).toBe("សៅរ៍ 26 ធ្នូ");
	});

	it("reads Khmer digits and the word រៀល", () => {
		const r = parseLine("បាយ ៨០០០រៀល");
		expect(r.ok && r.expense).toMatchObject({ description: "បាយ", amount: 8000, currency: "KHR" });
	});
});
