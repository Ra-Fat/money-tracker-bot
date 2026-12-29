import type { Bot } from "grammy";
import { formatErrors, formatSavedReply, formatUndone } from "../../views/messages";
import { actionTime, type BotContext, requireSettings, todayOf } from "../context";
import { isRecurringStep, isSetupStep, isStep, looksLikeAnswer, type Data } from "../conversation";
import { ask } from "../ask";
import { categoryFromButton, undoKeyboard } from "../keyboards";
import { CATEGORY_LABEL_EN } from "../../domain/categories";
import { handleAnswer } from "./conversation.controller";

export function registerExpenseController(bot: Bot<BotContext>): void {
	bot.on("message:text", async (ctx) => {
		const text = ctx.message.text;
		if (text.startsWith("/")) {
			return ctx.reply("I don't know that command. Send /start to see what I can do.");
		}

		const category = categoryFromButton(text);
		if (category) {
			const settings = await requireSettings(ctx);
			if (!settings) return;
			const amounts = await ctx.services.expenses.frequentAmounts(category);
			return ask(ctx.api, ctx.chat.id, ctx.services, "quick:amount", {
				category,
				label: CATEGORY_LABEL_EN[category],
				amounts: amounts.map((a) => `${a.amount}:${a.currency}`).join("|"),
			}, todayOf(ctx));
		}

		const conv = await ctx.services.conversation.current();
		if (conv && isStep(conv.step)) {
			const everyMessageIsAnswer = isSetupStep(conv.step) || conv.step === "suggest:costs" || conv.step === "quick:amount" || isRecurringStep(conv.step);
			if (everyMessageIsAnswer || looksLikeAnswer(text)) {
				return handleAnswer(ctx, conv.step, conv.data as Data, text);
			}
		}

		const settings = await requireSettings(ctx);
		if (!settings) return;
		const result = await ctx.services.expenses.log(text, settings, todayOf(ctx), actionTime(ctx));
		if (!result.ok) return ctx.reply(formatErrors(result.errors));

		return ctx.reply(formatSavedReply(result.rows, result.snapshot), { reply_markup: undoKeyboard(result.batchId) });
	});

	bot.callbackQuery(/^undo:(.+)$/, async (ctx) => {
		const { removed, snapshot } = await ctx.services.expenses.undo(ctx.match[1] ?? "", todayOf(ctx));
		if (removed === 0) return ctx.answerCallbackQuery({ text: "Already undone." });
		await ctx.answerCallbackQuery({ text: "Undone." });
		if (snapshot) return ctx.editMessageText(formatUndone(removed, snapshot));
	});

	bot.callbackQuery(/^nospend:(\d{4}-\d{2}-\d{2})$/, async (ctx) => {
		await ctx.services.expenses.markNoSpend(ctx.match[1] ?? "");
		await ctx.answerCallbackQuery({ text: "Nice!" });
		return ctx.editMessageText("🙌 Marked as a no-spend day. Your streak continues!");
	});
}
