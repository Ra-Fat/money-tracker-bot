// /salary, /save, /limit and /rate: with no amount they show the current
// value; with an amount they change it (the rules are in SettingsService).

import type { Bot } from "grammy";
import { toUsdCents } from "../../domain/money";
import { parseAmount, type ParseAmountResult } from "../../domain/parse";
import type { Settings } from "../../models";
import type { Services } from "../../services";
import { formatStatus, usd } from "../../views/messages";
import { requireSettings, todayOf } from "../context";

// An amount you typed (dollars or riel) in US cents, at your current rate.
function toCents(parsed: Extract<ParseAmountResult, { ok: true }>, settings: Settings): number {
	return toUsdCents(parsed.amount, parsed.currency, settings.rielPerDollar);
}

export function registerSettingsController(bot: Bot, services: Services): void {
	bot.command("salary", async (ctx) => {
		const settings = await requireSettings(ctx, services);
		if (!settings) return;
		const arg = ctx.match.trim();
		if (!arg) return ctx.reply(`Your salary is ${usd(settings.salaryCents)} a month.\nTo change it: /salary 600`);
		const parsed = parseAmount(arg);
		if (!parsed.ok) return ctx.reply(`❌ ${parsed.error}`);
		const cents = toCents(parsed, settings);
		const result = await services.settings.changeSalary(settings, cents, todayOf(ctx));
		if (!result.ok) return ctx.reply(`❌ ${result.error}`);
		const note = result.appliesNextMonth ? "\nIt applies from your next payday (this first month uses the money you had left)." : "";
		return ctx.reply(`✅ Salary is now ${usd(cents)}.${note}\n\n${formatStatus(result.snapshot)}`);
	});

	bot.command("save", async (ctx) => {
		const settings = await requireSettings(ctx, services);
		if (!settings) return;
		const today = todayOf(ctx);
		const arg = ctx.match.trim();
		if (!arg) {
			const month = await services.settings.currentMonth(settings, today);
			return ctx.reply(`This month's savings goal is ${usd(month.savingsGoalCents)}.\nTo change it: /save 100 (or /save 0 for none)`);
		}
		const parsed = parseAmount(arg, true);
		if (!parsed.ok) return ctx.reply(`❌ ${parsed.error}`);
		const cents = toCents(parsed, settings);
		const result = await services.settings.changeSavingsGoal(settings, cents, today);
		if (!result.ok) return ctx.reply(`❌ ${result.error}`);
		return ctx.reply(`✅ Savings goal is now ${usd(cents)} this month.\n\n${formatStatus(result.snapshot)}`);
	});

	bot.command("limit", async (ctx) => {
		const settings = await requireSettings(ctx, services);
		if (!settings) return;
		const arg = ctx.match.trim();
		if (!arg) return ctx.reply(`Your daily limit is ${usd(settings.dailyLimitCents)}.\nTo change it: /limit 12`);
		const parsed = parseAmount(arg);
		if (!parsed.ok) return ctx.reply(`❌ ${parsed.error}`);
		const cents = toCents(parsed, settings);
		const result = await services.settings.changeDailyLimit(settings, cents, todayOf(ctx));
		if (!result.ok) return ctx.reply(`❌ ${result.error}`);
		return ctx.reply(`✅ Daily limit is now ${usd(cents)}.\n\n${formatStatus(result.snapshot)}`);
	});

	bot.command("rate", async (ctx) => {
		const settings = await requireSettings(ctx, services);
		if (!settings) return;
		const arg = ctx.match.trim().replaceAll(",", "");
		if (!arg) {
			return ctx.reply(`The rate is ${settings.rielPerDollar.toLocaleString("en-US")}៛ = $1.\nTo change it: /rate 4100`);
		}
		const rate = /^\d+$/.test(arg) ? Number(arg) : Number.NaN;
		const result = await services.settings.changeRate(rate);
		if (!result.ok) return ctx.reply(`❌ ${result.error}`);
		return ctx.reply(`✅ New riel expenses now use ${rate.toLocaleString("en-US")}៛ = $1.\nPast expenses keep the rate they were saved with.`);
	});
}
