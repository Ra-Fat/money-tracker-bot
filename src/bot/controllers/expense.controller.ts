// Logging expenses: every text message that isn't a command or an answer,
// plus the Undo and "Spent nothing today" buttons.

import type { Bot } from "grammy";
import type { Services } from "../../services";
import { formatErrors, formatSavedReply, formatUndone } from "../../views/messages";
import { actionTime, requireSettings, todayOf } from "../context";
import { isSetupStep, isStep, looksLikeAnswer, type Data } from "../conversation";
import { undoKeyboard } from "../keyboards";
import { handleAnswer } from "./conversation.controller";

export function registerExpenseController(bot: Bot, services: Services): void {
	bot.on("message:text", async (ctx) => {
		const text = ctx.message.text;
		if (text.startsWith("/")) {
			return ctx.reply("I don't know that command. Send /start to see what I can do.");
		}

		// Waiting for an answer?
		const conv = await services.conversation.current();
		if (conv && isStep(conv.step)) {
			// During setup and /suggest, every message is an answer. During the
			// payday questions, amounts are answers; anything else (like
			// "lunch 3") is still saved as an expense.
			const everyMessageIsAnswer = isSetupStep(conv.step) || conv.step === "suggest:costs";
			if (everyMessageIsAnswer || looksLikeAnswer(text)) {
				return handleAnswer(ctx, services, conv.step, conv.data as Data, text);
			}
		}

		const settings = await requireSettings(ctx, services);
		if (!settings) return;
		const result = await services.expenses.log(text, settings, todayOf(ctx), actionTime(ctx));
		if (!result.ok) return ctx.reply(formatErrors(result.errors));
		// The Undo button carries the batch id ("undo:<id>", well under
		// Telegram's 64-byte limit for button data).
		return ctx.reply(formatSavedReply(result.rows, result.snapshot), { reply_markup: undoKeyboard(result.batchId) });
	});

	// Undo: delete that message's batch, then replace the message text and
	// remove the button (no double undo).
	bot.callbackQuery(/^undo:(.+)$/, async (ctx) => {
		const { removed, snapshot } = await services.expenses.undo(ctx.match[1] ?? "", todayOf(ctx));
		if (removed === 0) return ctx.answerCallbackQuery({ text: "Already undone." });
		await ctx.answerCallbackQuery({ text: "Undone." });
		if (snapshot) return ctx.editMessageText(formatUndone(removed, snapshot));
	});

	// "Spent nothing today" from the 9 PM reminder.
	bot.callbackQuery(/^nospend:(\d{4}-\d{2}-\d{2})$/, async (ctx) => {
		await services.expenses.markNoSpend(ctx.match[1] ?? "");
		await ctx.answerCallbackQuery({ text: "Nice!" });
		return ctx.editMessageText("🙌 Marked as a no-spend day. Your streak continues!");
	});
}
