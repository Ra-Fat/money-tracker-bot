// /suggest: three quick questions about your regular costs, then a suggested
// savings goal and daily limit with a "Use these" button.

import type { Bot } from "grammy";
import type { Services } from "../../services";
import { formatStatus, usd } from "../../views/messages";
import { ask } from "../ask";
import { requireSettings, todayOf } from "../context";

export function registerSuggestController(bot: Bot, services: Services): void {
	bot.command("suggest", async (ctx) => {
		const settings = await requireSettings(ctx, services);
		if (!settings) return;
		return ask(ctx.api, ctx.chat!.id, services, "suggest:costs", {
			salaryCents: settings.salaryCents,
			rate: settings.rielPerDollar,
		}, todayOf(ctx));
	});

	// "Use these" / "No thanks".
	bot.callbackQuery(/^apply:(?:(\d+):(\d+)|no)$/, async (ctx) => {
		await ctx.answerCallbackQuery();
		await ctx.editMessageReplyMarkup(); // remove the buttons
		if (!ctx.match[1]) return ctx.reply("OK, nothing changed.");
		const goal = Number(ctx.match[1]);
		const limit = Number(ctx.match[2]);
		const result = await services.settings.applySuggestion(goal, limit, todayOf(ctx));
		if (!result?.ok) return;
		const note = result.goalStartsNextMonth ? "\nThe savings goal starts from your next payday." : "";
		return ctx.reply(`✅ Savings goal ${usd(goal)}, daily limit ${usd(limit)}.${note}\n\n${formatStatus(result.snapshot)}`);
	});
}
