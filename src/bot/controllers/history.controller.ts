// /clear: step 1 picks what to delete, step 2 says exactly what will go and
// asks to confirm. Nothing is deleted without the "Yes, delete" button.

import type { Bot } from "grammy";
import type { Services } from "../../services";
import { plural, requireSettings, todayOf } from "../context";
import { clearMenuKeyboard, confirmClearKeyboard, confirmResetKeyboard } from "../keyboards";

export function registerHistoryController(bot: Bot, services: Services): void {
	bot.command("clear", async (ctx) => {
		if (!(await requireSettings(ctx, services))) return;
		return ctx.reply("🗑 What do you want to delete?", { reply_markup: clearMenuKeyboard() });
	});

	// Step 2: confirm.
	bot.callbackQuery(/^clear:(today|month|all|reset|cancel)$/, async (ctx) => {
		await ctx.answerCallbackQuery();
		const scope = ctx.match[1];
		if (scope === "cancel") return ctx.editMessageText("OK, nothing was deleted.");
		if (scope === "reset") {
			return ctx.editMessageText(
				"⚠️ Delete EVERYTHING: all expenses, months and your settings? You will answer the setup questions again. This can't be undone.",
				{ reply_markup: confirmResetKeyboard() },
			);
		}
		const settings = await services.settings.get();
		if (!settings) return;
		const range = await services.history.preview(scope as "today" | "month" | "all", settings, todayOf(ctx));
		if (range.count === 0) return ctx.editMessageText(`There's nothing to delete in ${range.what}.`);
		return ctx.editMessageText(`⚠️ Delete ${plural(range.count, "expense")}: ${range.what}? This can't be undone.`, {
			reply_markup: confirmClearKeyboard(range.start, range.end),
		});
	});

	// Confirmed. The button carries the exact dates (or "reset").
	bot.callbackQuery(/^clear!:(?:(\d{4}-\d{2}-\d{2}):(\d{4}-\d{2}-\d{2})|reset)$/, async (ctx) => {
		await ctx.answerCallbackQuery();
		if (!ctx.match[1]) {
			await services.history.deleteEverything();
			return ctx.editMessageText("🗑 Everything was deleted. Send /start to set up again.");
		}
		const removed = await services.history.deleteBetween(ctx.match[1], ctx.match[2]!);
		return ctx.editMessageText(`🗑 Deleted ${plural(removed, "expense")}.`);
	});
}
