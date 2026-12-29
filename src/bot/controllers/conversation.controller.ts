import type { Bot } from "grammy";
import { isCategory } from "../../domain/categories";
import { parseMessage, withCurrency } from "../../domain/parse";
import { isLang, ordinal, plural, tr, trError } from "../../i18n";
import type { Category, Currency, Every } from "../../models";
import { formatErrors, formatRecurringAdded, formatSavedReply, helpText, privacyText, startText, usd } from "../../views/messages";
import { ask } from "../ask";
import { actionTime, type BotContext, requireSettings, todayOf } from "../context";
import { answer, isRecurringStep, isSetupStep, isStep, type Data, type Step } from "../conversation";
import { applySuggestionKeyboard, categoryKeyboard, languageKeyboard, undoKeyboard } from "../keyboards";

const CHOOSE_LANGUAGE = "🌐 សូមជ្រើសរើសភាសា / Choose your language";

export function registerConversationController(bot: Bot<BotContext>): void {
	bot.command("start", async (ctx) => {
		if (!(await ctx.services.preferences.language())) return ctx.reply(CHOOSE_LANGUAGE, { reply_markup: languageKeyboard() });
		if (await ctx.services.settings.get()) return ctx.reply(startText(ctx.lang), { reply_markup: categoryKeyboard(ctx.lang) });
		return welcome(ctx);
	});

	bot.command("language", (ctx) => ctx.reply(CHOOSE_LANGUAGE, { reply_markup: languageKeyboard() }));

	bot.callbackQuery(/^lang:(en|km)$/, async (ctx) => {
		const lang = ctx.match[1];
		if (!isLang(lang)) return;
		await ctx.services.preferences.setLanguage(lang);
		ctx.lang = lang;
		await ctx.answerCallbackQuery();
		await ctx.editMessageText(tr(lang, "✅ Language: English"));
		if (await ctx.services.settings.get()) return ctx.reply(startText(lang), { reply_markup: categoryKeyboard(lang) });
		if (await ctx.services.conversation.current()) return;
		return welcome(ctx);
	});

	bot.command("help", (ctx) => ctx.reply(helpText(ctx.lang), { reply_markup: categoryKeyboard(ctx.lang) }));

	bot.command("privacy", (ctx) => ctx.reply(privacyText(ctx.lang)));

	bot.command("setup", (ctx) => startSetup(ctx));

	bot.command("cancel", async (ctx) => {
		const conv = await ctx.services.conversation.current();
		if (!conv) return ctx.reply(tr(ctx.lang, "There's nothing to cancel."));
		if (isSetupStep(conv.step) && !(await ctx.services.settings.get())) {
			return ctx.reply(tr(ctx.lang, "Setup has to be finished before the bot can work. Send /start to begin again."));
		}
		await ctx.services.conversation.clear();
		return ctx.reply(tr(ctx.lang, "Cancelled."));
	});

	bot.callbackQuery(/^conv:(.+)$/, async (ctx) => {
		const conv = await ctx.services.conversation.current();
		if (!conv || !isStep(conv.step)) {
			return ctx.answerCallbackQuery({ text: tr(ctx.lang, "That question is already answered.") });
		}
		await ctx.answerCallbackQuery();
		await ctx.editMessageReplyMarkup();
		return handleAnswer(ctx, conv.step, conv.data as Data, ctx.match[1] ?? "");
	});
}

async function welcome(ctx: BotContext): Promise<void> {
	await ctx.reply(`${tr(ctx.lang, "👋 Welcome! I help you track what you spend, in dollars and riel.")}\n\n${privacyText(ctx.lang)}`);
	await startSetup(ctx);
}

function startSetup(ctx: BotContext): Promise<void> {
	return ask(ctx.api, ctx.chat!.id, ctx.services, "setup:salary", {}, todayOf(ctx), ctx.lang);
}

export async function handleAnswer(ctx: BotContext, step: Step, data: Data, text: string): Promise<void> {
	const today = todayOf(ctx);
	if (text.trim().toLowerCase() === "cancel" && !isSetupStep(step)) {
		await ctx.services.conversation.clear();
		await ctx.reply(tr(ctx.lang, "Cancelled."));
		return;
	}
	const result = answer(step, data, text, ctx.lang);
	if (!result.ok) {
		await ctx.reply(`❌ ${result.error}`);
		return;
	}
	if (result.next) {
		await ask(ctx.api, ctx.chat!.id, ctx.services, result.next, result.data, today, ctx.lang);
		return;
	}
	await ctx.services.conversation.clear();
	if (isSetupStep(step)) await finishSetup(ctx, result.data, today);
	else if (step === "suggest:costs") await finishSuggest(ctx, result.data);
	else if (step === "quick:amount") await finishQuick(ctx, result.data, today);
	else if (step === "confirm:currency") await finishCurrency(ctx, result.data, today);
	else if (isRecurringStep(step)) await finishRecurring(ctx, result.data, today);
	else await finishPayday(ctx, result.data, today);
}

async function finishSetup(ctx: BotContext, data: Data, today: string): Promise<void> {
	const L = ctx.lang;
	const fromLeft = data.leftCents !== undefined;
	const { settings, firstMonth, daysLeft } = await ctx.services.settings.completeSetup(
		{
			salaryCents: Number(data.salaryCents),
			payday: Number(data.payday),
			savingsGoalCents: Number(data.savingsGoalCents),
			dailyLimitCents: Number(data.dailyLimitCents),
			leftCents: fromLeft ? Number(data.leftCents) : undefined,
		},
		today,
	);
	if (!(await ctx.services.preferences.language())) await ctx.services.preferences.setLanguage(L);
	const until = tr(L, "Until {0}: {1} to spend", firstMonth.periodEnd, usd(firstMonth.budgetCents));
	await ctx.reply(
		[
			tr(L, "✅ All set!"),
			tr(L, "Salary: {0} · payday: the {1}", usd(settings.salaryCents), ordinal(settings.payday, L)),
			settings.savingsGoalCents > 0
				? tr(L, "Savings goal: {0} a month (from your next payday)", usd(settings.savingsGoalCents))
				: tr(L, "Savings goal: none"),
			tr(L, "Daily limit: {0}", usd(settings.dailyLimitCents)),
			fromLeft ? until : `${until} (${usd(settings.dailyLimitCents)} × ${plural(daysLeft, "day", L)})`,
			"",
			tr(L, "Now tap a category below to log what you spend, or just type it, for example: lunch 8000r"),
		].join("\n"),
		{ reply_markup: categoryKeyboard(L) },
	);
}

async function finishQuick(ctx: BotContext, data: Data, today: string): Promise<void> {
	const settings = await requireSettings(ctx);
	if (!settings) return;
	const result = await ctx.services.expenses.save(
		[{ description: String(data.description), amount: Number(data.amount), currency: data.currency as Currency, isBig: false, category: data.category as Category }],
		settings,
		today,
		actionTime(ctx),
	);
	await ctx.reply(formatSavedReply(result.rows, result.snapshot, ctx.lang), { reply_markup: undoKeyboard(result.batchId, ctx.lang) });
}

async function finishCurrency(ctx: BotContext, data: Data, today: string): Promise<void> {
	const settings = await requireSettings(ctx);
	if (!settings) return;
	const parsed = parseMessage(withCurrency(String(data.text), data.currency as Currency), (f) => trError(ctx.lang, f));
	if (!parsed.ok) {
		await ctx.reply(formatErrors(parsed.errors, ctx.lang));
		return;
	}
	const category = data.category && isCategory(String(data.category)) ? (String(data.category) as Category) : undefined;
	const expenses = category ? parsed.expenses.map((e) => ({ ...e, category })) : parsed.expenses;
	const result = await ctx.services.expenses.save(expenses, settings, today, actionTime(ctx));
	await ctx.reply(formatSavedReply(result.rows, result.snapshot, ctx.lang), { reply_markup: undoKeyboard(result.batchId, ctx.lang) });
}

async function finishRecurring(ctx: BotContext, data: Data, today: string): Promise<void> {
	const added = await ctx.services.recurring.add({
		description: String(data.description),
		category: data.category as Category,
		amount: Number(data.amount),
		currency: data.currency as Currency,
		every: data.every as Every,
		day: Number(data.day),
	});
	if (!added) {
		await ctx.reply(tr(ctx.lang, "You already have 20 regular costs. Remove one with /recurring first."));
		return;
	}
	await ctx.reply(formatRecurringAdded(added, today, ctx.lang));
}

async function finishSuggest(ctx: BotContext, data: Data): Promise<void> {
	await ctx.reply(String(data.suggestionText), {
		reply_markup: applySuggestionKeyboard(Number(data.suggestedGoalCents), Number(data.suggestedLimitCents), ctx.lang),
	});
}

async function finishPayday(ctx: BotContext, data: Data, today: string): Promise<void> {
	const salaryCents = Number(data.salaryCents);
	const savingsGoalCents = Number(data.savingsGoalCents);
	const saved = await ctx.services.settings.applyPaydayAnswers(salaryCents, savingsGoalCents, String(data.periodStart), today);
	if (!saved) return;
	await ctx.reply(
		tr(ctx.lang, "✅ This month: salary {0}, saving {1} → {2} to spend.", usd(salaryCents), usd(savingsGoalCents), usd(salaryCents - savingsGoalCents)),
	);
}
