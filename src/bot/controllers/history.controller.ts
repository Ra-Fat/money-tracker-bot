import type { Bot } from "grammy";
import { plural, tr, type Lang } from "../../i18n";
import type { ClearRange } from "../../services/history.service";
import { type BotContext, requireSettings, todayOf } from "../context";
import { clearMenuKeyboard, confirmClearKeyboard, confirmResetKeyboard } from "../keyboards";

function what(range: ClearRange, L: Lang): string {
	if (range.scope === "today") return tr(L, "today's expenses ({0})", range.start);
	if (range.scope === "month") return tr(L, "this month's expenses ({0} to {1})", range.start, range.end);
	return tr(L, "ALL your expenses");
}

export function registerHistoryController(bot: Bot<BotContext>): void {
	bot.command("clear", async (ctx) => {
		if (!(await requireSettings(ctx))) return;
		return ctx.reply(tr(ctx.lang, "🗑 What do you want to delete?"), { reply_markup: clearMenuKeyboard(ctx.lang) });
	});

	bot.callbackQuery(/^clear:(today|month|all|reset|cancel)$/, async (ctx) => {
		const L = ctx.lang;
		await ctx.answerCallbackQuery();
		const scope = ctx.match[1];
		if (scope === "cancel") return ctx.editMessageText(tr(L, "OK, nothing was deleted."));
		if (scope === "reset") {
			return ctx.editMessageText(
				tr(L, "⚠️ Delete EVERYTHING: all expenses, months and your settings? You will answer the setup questions again. This can't be undone."),
				{ reply_markup: confirmResetKeyboard(L) },
			);
		}
		const settings = await ctx.services.settings.get();
		if (!settings) return;
		const range = await ctx.services.history.preview(scope as "today" | "month" | "all", settings, todayOf(ctx));
		if (range.count === 0) return ctx.editMessageText(tr(L, "There's nothing to delete in {0}.", what(range, L)));
		return ctx.editMessageText(tr(L, "⚠️ Delete {0}: {1}? This can't be undone.", plural(range.count, "expense", L), what(range, L)), {
			reply_markup: confirmClearKeyboard(range.start, range.end, L),
		});
	});

	bot.callbackQuery(/^clear!:(?:(\d{4}-\d{2}-\d{2}):(\d{4}-\d{2}-\d{2})|reset)$/, async (ctx) => {
		const L = ctx.lang;
		await ctx.answerCallbackQuery();
		if (!ctx.match[1]) {
			await ctx.services.history.deleteEverything();
			return ctx.editMessageText(tr(L, "🗑 Everything was deleted. Send /start to set up again."));
		}
		const removed = await ctx.services.history.deleteBetween(ctx.match[1], ctx.match[2]!);
		return ctx.editMessageText(tr(L, "🗑 Deleted {0}.", plural(removed, "expense", L)));
	});
}
