import type { Bot } from "grammy";
import { tr } from "../../i18n";
import { formatStatus, usd } from "../../views/messages";
import { ask } from "../ask";
import { type BotContext, requireSettings, todayOf } from "../context";

export function registerSuggestController(bot: Bot<BotContext>): void {
	bot.command("suggest", async (ctx) => {
		const settings = await requireSettings(ctx);
		if (!settings) return;
		return ask(ctx.api, ctx.chat!.id, ctx.services, "suggest:costs", {
			salaryCents: settings.salaryCents,
			rate: settings.rielPerDollar,
		}, todayOf(ctx), ctx.lang);
	});

	bot.callbackQuery(/^apply:(?:(\d+):(\d+)|no)$/, async (ctx) => {
		const L = ctx.lang;
		await ctx.answerCallbackQuery();
		await ctx.editMessageReplyMarkup();
		if (!ctx.match[1]) return ctx.reply(tr(L, "OK, nothing changed."));
		const goal = Number(ctx.match[1]);
		const limit = Number(ctx.match[2]);
		const result = await ctx.services.settings.applySuggestion(goal, limit, todayOf(ctx));
		if (!result?.ok) return;
		const note = result.goalStartsNextMonth ? `\n${tr(L, "The savings goal starts from your next payday.")}` : "";
		return ctx.reply(`${tr(L, "✅ Savings goal {0}, daily limit {1}.", usd(goal), usd(limit))}${note}\n\n${formatStatus(result.snapshot, L)}`);
	});
}
