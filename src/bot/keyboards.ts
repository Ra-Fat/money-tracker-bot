import { InlineKeyboard, Keyboard } from "grammy";
import { CATEGORIES, CATEGORY_EMOJI, CATEGORY_LABEL_EN } from "../domain/categories";
import type { Category } from "../models";
import { usd } from "../views/messages";

export const categoryButton = (c: Category) => `${CATEGORY_EMOJI[c]} ${CATEGORY_LABEL_EN[c]}`;

export function categoryFromButton(text: string): Category | null {
	return CATEGORIES.find((c) => categoryButton(c) === text.trim()) ?? null;
}

export function categoryKeyboard(): Keyboard {
	const k = new Keyboard();
	CATEGORIES.forEach((c, i) => {
		k.text(categoryButton(c));
		if (i % 3 === 2) k.row();
	});
	return k.resized().persistent();
}

export const undoKeyboard = (batchId: string) => new InlineKeyboard().text("↩️ Undo", `undo:${batchId}`);

export const noSpendKeyboard = (date: string) => new InlineKeyboard().text("🙌 Spent nothing today", `nospend:${date}`);

export const clearMenuKeyboard = () =>
	new InlineKeyboard()
		.text("Today's expenses", "clear:today").row()
		.text("This month's expenses", "clear:month").row()
		.text("All expenses", "clear:all").row()
		.text("Everything (start over)", "clear:reset").row()
		.text("Cancel", "clear:cancel");

export const confirmClearKeyboard = (start: string, end: string) =>
	new InlineKeyboard().text("Yes, delete", `clear!:${start}:${end}`).text("Cancel", "clear:cancel");

export const confirmResetKeyboard = () =>
	new InlineKeyboard().text("Yes, delete everything", "clear!:reset").text("Cancel", "clear:cancel");

export const applySuggestionKeyboard = (goalCents: number, limitCents: number) =>
	new InlineKeyboard()
		.text(`Use these: save ${usd(goalCents)}, limit ${usd(limitCents)}`, `apply:${goalCents}:${limitCents}`)
		.row()
		.text("No thanks", "apply:no");
