import type { Bot } from "grammy";
import { toUsdCents } from "../../domain/money";
import { parseAmount, type ParseAmountResult } from "../../domain/parse";
import { tr, trError } from "../../i18n";
import type { Settings } from "../../models";
import { formatStatus, usd } from "../../views/messages";
import { type BotContext, requireSettings, todayOf } from "../context";

function toCents(parsed: Extract<ParseAmountResult, { ok: true }>, settings: Settings): number {
	return toUsdCents(parsed.amount, parsed.currency, settings.rielPerDollar);
}

export function registerSettingsController(bot: Bot<BotContext>): void {
	bot.command("salary", async (ctx) => {
		const L = ctx.lang;
		const settings = await requireSettings(ctx);
		if (!settings) return;
		const arg = ctx.match.trim();
		if (!arg) return ctx.reply(tr(L, "Your salary is {0} a month.\nTo change it: /salary 600", usd(settings.salaryCents)));
		const parsed = parseAmount(arg);
		if (!parsed.ok) return ctx.reply(`❌ ${trError(L, parsed)}`);
		const cents = toCents(parsed, settings);
		const result = await ctx.services.settings.changeSalary(settings, cents, todayOf(ctx));
		if (!result.ok) return ctx.reply(`❌ ${trError(L, result)}`);
		const note = result.appliesNextMonth ? `\n${tr(L, "It applies from your next payday (this first month uses the money you had left).")}` : "";
		return ctx.reply(`${tr(L, "✅ Salary is now {0}.", usd(cents))}${note}\n\n${formatStatus(result.snapshot, L)}`);
	});

	bot.command("save", async (ctx) => {
		const L = ctx.lang;
		const settings = await requireSettings(ctx);
		if (!settings) return;
		const today = todayOf(ctx);
		const arg = ctx.match.trim();
		if (!arg) {
			const month = await ctx.services.settings.currentMonth(settings, today);
			return ctx.reply(tr(L, "This month's savings goal is {0}.\nTo change it: /save 100 (or /save 0 for none)", usd(month.savingsGoalCents)));
		}
		const parsed = parseAmount(arg, true);
		if (!parsed.ok) return ctx.reply(`❌ ${trError(L, parsed)}`);
		const cents = toCents(parsed, settings);
		const result = await ctx.services.settings.changeSavingsGoal(settings, cents, today);
		if (!result.ok) return ctx.reply(`❌ ${trError(L, result)}`);
		return ctx.reply(`${tr(L, "✅ Savings goal is now {0} this month.", usd(cents))}\n\n${formatStatus(result.snapshot, L)}`);
	});

	bot.command("limit", async (ctx) => {
		const L = ctx.lang;
		const settings = await requireSettings(ctx);
		if (!settings) return;
		const arg = ctx.match.trim();
		if (!arg) return ctx.reply(tr(L, "Your daily limit is {0}.\nTo change it: /limit 12", usd(settings.dailyLimitCents)));
		const parsed = parseAmount(arg);
		if (!parsed.ok) return ctx.reply(`❌ ${trError(L, parsed)}`);
		const cents = toCents(parsed, settings);
		const result = await ctx.services.settings.changeDailyLimit(settings, cents, todayOf(ctx));
		if (!result.ok) return ctx.reply(`❌ ${trError(L, result)}`);
		return ctx.reply(`${tr(L, "✅ Daily limit is now {0}.", usd(cents))}\n\n${formatStatus(result.snapshot, L)}`);
	});

	bot.command("rate", async (ctx) => {
		const L = ctx.lang;
		const settings = await requireSettings(ctx);
		if (!settings) return;
		const arg = ctx.match.trim().replaceAll(",", "");
		if (!arg) return ctx.reply(tr(L, "The rate is {0}៛ = $1.\nTo change it: /rate 4100", settings.rielPerDollar.toLocaleString("en-US")));
		const rate = /^\d+$/.test(arg) ? Number(arg) : Number.NaN;
		const result = await ctx.services.settings.changeRate(rate);
		if (!result.ok) return ctx.reply(`❌ ${trError(L, result)}`);
		return ctx.reply(tr(L, "✅ New riel expenses now use {0}៛ = $1.\nPast expenses keep the rate they were saved with.", rate.toLocaleString("en-US")));
	});
}
