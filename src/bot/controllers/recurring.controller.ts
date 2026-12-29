import { InlineKeyboard, type Bot } from "grammy";
import { dayOfMonth, weekdayOf } from "../../domain/recurring";
import { tr, type Lang } from "../../i18n";
import type { Recurring } from "../../models";
import { formatAmount, formatRecurringList } from "../../views/messages";
import { ask } from "../ask";
import { type BotContext, requireSettings, todayOf } from "../context";

function listKeyboard(list: Recurring[], L: Lang): InlineKeyboard {
	const k = new InlineKeyboard();
	for (const r of list) k.text(`🗑 ${r.description} ${formatAmount(r.amount, r.currency)}`, `rec:del:${r.id}`).row();
	return k.text(tr(L, "➕ Add a regular cost"), "rec:add");
}

export function registerRecurringController(bot: Bot<BotContext>): void {
	bot.command("recurring", async (ctx) => {
		if (!(await requireSettings(ctx))) return;
		const list = await ctx.services.recurring.list();
		return ctx.reply(formatRecurringList(list, ctx.lang), { reply_markup: listKeyboard(list, ctx.lang) });
	});

	bot.callbackQuery("rec:add", async (ctx) => {
		await ctx.answerCallbackQuery();
		const today = todayOf(ctx);
		return ask(ctx.api, ctx.chat!.id, ctx.services, "recurring:what", { todayDay: dayOfMonth(today), todayWeekday: weekdayOf(today) }, today, ctx.lang);
	});

	bot.callbackQuery(/^rec:del:(\d+)$/, async (ctx) => {
		const removed = await ctx.services.recurring.remove(Number(ctx.match[1]));
		await ctx.answerCallbackQuery({ text: removed ? tr(ctx.lang, "Removed.") : tr(ctx.lang, "Already removed.") });
		const list = await ctx.services.recurring.list();
		return ctx.editMessageText(formatRecurringList(list, ctx.lang), { reply_markup: listKeyboard(list, ctx.lang) });
	});
}
