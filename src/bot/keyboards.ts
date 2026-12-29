import { InlineKeyboard, Keyboard } from "grammy";
import { CATEGORIES, CATEGORY_EMOJI } from "../domain/categories";
import { tr, type Lang } from "../i18n";
import type { Category } from "../models";
import { categoryLabel, usd } from "../views/messages";

export const categoryButton = (c: Category, L: Lang = "en") => `${CATEGORY_EMOJI[c]} ${categoryLabel(c, L)}`;

export function categoryFromButton(text: string): Category | null {
	const t = text.trim();
	return CATEGORIES.find((c) => categoryButton(c, "en") === t || categoryButton(c, "km") === t) ?? null;
}

export function categoryKeyboard(L: Lang = "en"): Keyboard {
	const k = new Keyboard();
	CATEGORIES.forEach((c, i) => {
		k.text(categoryButton(c, L));
		if (i % 3 === 2) k.row();
	});
	return k.resized().persistent();
}

export const languageKeyboard = () => new InlineKeyboard().text("🇰🇭 ភាសាខ្មែរ", "lang:km").text("🇬🇧 English", "lang:en");

export const undoKeyboard = (batchId: string, L: Lang = "en") => new InlineKeyboard().text(tr(L, "↩️ Undo"), `undo:${batchId}`);

export const noSpendKeyboard = (date: string, L: Lang = "en") => new InlineKeyboard().text(tr(L, "🙌 Spent nothing today"), `nospend:${date}`);

export const clearMenuKeyboard = (L: Lang = "en") =>
	new InlineKeyboard()
		.text(tr(L, "Today's expenses"), "clear:today").row()
		.text(tr(L, "This month's expenses"), "clear:month").row()
		.text(tr(L, "All expenses"), "clear:all").row()
		.text(tr(L, "Everything (start over)"), "clear:reset").row()
		.text(tr(L, "Cancel"), "clear:cancel");

export const confirmClearKeyboard = (start: string, end: string, L: Lang = "en") =>
	new InlineKeyboard().text(tr(L, "Yes, delete"), `clear!:${start}:${end}`).text(tr(L, "Cancel"), "clear:cancel");

export const confirmResetKeyboard = (L: Lang = "en") =>
	new InlineKeyboard().text(tr(L, "Yes, delete everything"), "clear!:reset").text(tr(L, "Cancel"), "clear:cancel");

export const applySuggestionKeyboard = (goalCents: number, limitCents: number, L: Lang = "en") =>
	new InlineKeyboard()
		.text(tr(L, "Use these: save {0}, limit {1}", usd(goalCents), usd(limitCents)), `apply:${goalCents}:${limitCents}`)
		.row()
		.text(tr(L, "No thanks"), "apply:no");
