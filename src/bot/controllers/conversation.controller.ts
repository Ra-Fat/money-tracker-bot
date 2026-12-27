// The question-and-answer flows: setup (/start, /setup), the payday
// questions, and /suggest. Also /cancel and the question buttons.

import type { Bot, Context } from "grammy";
import type { Services } from "../../services";
import { HELP_TEXT, usd } from "../../views/messages";
import { ask } from "../ask";
import { plural, todayOf } from "../context";
import { answer, isSetupStep, isStep, ordinal, type Data, type Step } from "../conversation";
import { applySuggestionKeyboard } from "../keyboards";

export function registerConversationController(bot: Bot, services: Services): void {
	// /start: setup the first time, help afterwards.
	bot.command("start", async (ctx) => {
		if (await services.settings.get()) return ctx.reply(HELP_TEXT);
		return startSetup(ctx, services);
	});

	// /setup: answer the setup questions again (expenses are kept).
	bot.command("setup", (ctx) => startSetup(ctx, services));

	// /cancel: stop answering an open question (not the first setup).
	bot.command("cancel", async (ctx) => {
		const conv = await services.conversation.current();
		if (!conv) return ctx.reply("There's nothing to cancel.");
		if (isSetupStep(conv.step) && !(await services.settings.get())) {
			return ctx.reply("Setup has to be finished before the bot can work. Send /start to begin again.");
		}
		await services.conversation.clear();
		return ctx.reply("Cancelled.");
	});

	// Question buttons (Skip, Same, ...): treated exactly like typing the answer.
	bot.callbackQuery(/^conv:(.+)$/, async (ctx) => {
		const conv = await services.conversation.current();
		if (!conv || !isStep(conv.step)) {
			return ctx.answerCallbackQuery({ text: "That question is already answered." });
		}
		await ctx.answerCallbackQuery();
		await ctx.editMessageReplyMarkup(); // remove the buttons from the old question
		return handleAnswer(ctx, services, conv.step, conv.data as Data, ctx.match[1] ?? "");
	});
}

function startSetup(ctx: Context, services: Services): Promise<void> {
	return ask(ctx.api, ctx.chat!.id, services, "setup:salary", {}, todayOf(ctx));
}

// Applies one answer to the question we're waiting for: ask the next
// question, or finish the flow on the last answer.
export async function handleAnswer(ctx: Context, services: Services, step: Step, data: Data, text: string): Promise<void> {
	const today = todayOf(ctx);
	if (text.trim().toLowerCase() === "cancel" && !isSetupStep(step)) {
		await services.conversation.clear();
		await ctx.reply("Cancelled.");
		return;
	}
	const result = answer(step, data, text);
	if (!result.ok) {
		await ctx.reply(`❌ ${result.error}`);
		return;
	}
	if (result.next) {
		await ask(ctx.api, ctx.chat!.id, services, result.next, result.data, today);
		return;
	}
	await services.conversation.clear();
	if (isSetupStep(step)) await finishSetup(ctx, services, result.data, today);
	else if (step === "suggest:costs") await finishSuggest(ctx, result.data);
	else await finishPayday(ctx, services, result.data, today);
}

async function finishSetup(ctx: Context, services: Services, data: Data, today: string): Promise<void> {
	const fromLeft = data.leftCents !== undefined;
	const { settings, firstMonth, daysLeft } = await services.settings.completeSetup(
		{
			salaryCents: Number(data.salaryCents),
			payday: Number(data.payday),
			savingsGoalCents: Number(data.savingsGoalCents),
			dailyLimitCents: Number(data.dailyLimitCents),
			leftCents: fromLeft ? Number(data.leftCents) : undefined,
		},
		today,
	);
	const until = `Until ${firstMonth.periodEnd}: ${usd(firstMonth.budgetCents)} to spend`;
	await ctx.reply(
		[
			"✅ All set!",
			`Salary: ${usd(settings.salaryCents)} · payday: the ${ordinal(settings.payday)}`,
			settings.savingsGoalCents > 0
				? `Savings goal: ${usd(settings.savingsGoalCents)} a month (from your next payday)`
				: "Savings goal: none",
			`Daily limit: ${usd(settings.dailyLimitCents)}`,
			fromLeft ? until : `${until} (${usd(settings.dailyLimitCents)} × ${plural(daysLeft, "day")})`,
			"",
			"Now just send what you spend, for example: lunch 8000r",
		].join("\n"),
	);
}

// /suggest finished: show the suggestion with a button to apply it.
async function finishSuggest(ctx: Context, data: Data): Promise<void> {
	await ctx.reply(String(data.suggestionText), {
		reply_markup: applySuggestionKeyboard(Number(data.suggestedGoalCents), Number(data.suggestedLimitCents)),
	});
}

async function finishPayday(ctx: Context, services: Services, data: Data, today: string): Promise<void> {
	const salaryCents = Number(data.salaryCents);
	const savingsGoalCents = Number(data.savingsGoalCents);
	const saved = await services.settings.applyPaydayAnswers(salaryCents, savingsGoalCents, String(data.periodStart), today);
	if (!saved) return;
	await ctx.reply(
		`✅ This month: salary ${usd(salaryCents)}, saving ${usd(savingsGoalCents)} → ${usd(salaryCents - savingsGoalCents)} to spend.`,
	);
}
