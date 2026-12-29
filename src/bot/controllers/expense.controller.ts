import type { Bot } from "grammy";
import { tr, trError } from "../../i18n";
import { categoryLabel, formatErrors, formatSavedReply, formatUndone } from "../../views/messages";
import { ask } from "../ask";
import { actionTime, type BotContext, requireSettings, todayOf } from "../context";
import { linesNeedingCurrency, parseMessage } from "../../domain/parse";
import { isRecurringStep, isSetupStep, isStep, looksLikeAnswer, type Data } from "../conversation";
import { categoryFromButton, undoKeyboard } from "../keyboards";
import { handleAnswer } from "./conversation.controller";

export function registerExpenseController(bot: Bot<BotContext>): void {
	bot.on("message:text", async (ctx) => {
		const L = ctx.lang;
		const text = ctx.message.text;
		if (text.startsWith("/")) {
			return ctx.reply(tr(L, "I don't know that command. Send /start to see what I can do."));
		}

		const category = categoryFromButton(text);
		if (category) {
			const settings = await requireSettings(ctx);
			if (!settings) return;
			const amounts = await ctx.services.expenses.frequentAmounts(category);
			return ask(ctx.api, ctx.chat.id, ctx.services, "quick:amount", {
				category,
				label: categoryLabel(category, L),
				amounts: amounts.map((a) => `${a.amount}:${a.currency}`).join("|"),
			}, todayOf(ctx), L);
		}

		const conv = await ctx.services.conversation.current();
		if (conv && isStep(conv.step)) {
			const everyMessageIsAnswer = isSetupStep(conv.step) || conv.step === "suggest:costs" || conv.step === "quick:amount" || conv.step === "confirm:currency" || isRecurringStep(conv.step);
			if (everyMessageIsAnswer || looksLikeAnswer(text)) {
				return handleAnswer(ctx, conv.step, conv.data as Data, text);
			}
		}

		const settings = await requireSettings(ctx);
		if (!settings) return;
		if (linesNeedingCurrency(text).length > 0 && parseMessage(text).ok) {
			return ask(ctx.api, ctx.chat.id, ctx.services, "confirm:currency", { text }, todayOf(ctx), L);
		}
		const result = await ctx.services.expenses.log(text, settings, todayOf(ctx), actionTime(ctx), (f) => trError(L, f));
		if (!result.ok) return ctx.reply(formatErrors(result.errors, L));

		return ctx.reply(formatSavedReply(result.rows, result.snapshot, L), { reply_markup: undoKeyboard(result.batchId, L) });
	});

	bot.callbackQuery(/^undo:(.+)$/, async (ctx) => {
		const { removed, snapshot } = await ctx.services.expenses.undo(ctx.match[1] ?? "", todayOf(ctx));
		if (removed === 0) return ctx.answerCallbackQuery({ text: tr(ctx.lang, "Already undone.") });
		await ctx.answerCallbackQuery({ text: tr(ctx.lang, "Undone.") });
		if (snapshot) return ctx.editMessageText(formatUndone(removed, snapshot, ctx.lang));
	});

	bot.callbackQuery(/^nospend:(\d{4}-\d{2}-\d{2})$/, async (ctx) => {
		await ctx.services.expenses.markNoSpend(ctx.match[1] ?? "");
		await ctx.answerCallbackQuery({ text: tr(ctx.lang, "Nice!") });
		return ctx.editMessageText(tr(ctx.lang, "🙌 Marked as a no-spend day. Your streak continues!"));
	});
}
