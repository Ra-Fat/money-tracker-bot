// The inline buttons the bot attaches to messages. The text after ":" in each
// callback is what the button controllers match on.

import { InlineKeyboard } from "grammy";
import { usd } from "../views/messages";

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
