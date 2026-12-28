// /today, /month, /bill and /export: read-only views of your spending.

import { InputFile, type Bot } from "grammy";
import { verdict } from "../../views/bill.view";
import { expensesToCsv } from "../../views/csv";
import { formatMonth, formatToday } from "../../views/messages";
import { type BotContext, requireSettings, todayOf } from "../context";

export function registerReportController(bot: Bot<BotContext>): void {
	bot.command("today", async (ctx) => {
		const settings = await requireSettings(ctx);
		if (!settings) return;
		const { expenses, snapshot } = await ctx.services.expenses.today(settings, todayOf(ctx));
		return ctx.reply(formatToday(expenses, snapshot));
	});

	bot.command("month", async (ctx) => {
		const settings = await requireSettings(ctx);
		if (!settings) return;
		return ctx.reply(formatMonth(await ctx.services.ledger.snapshot(settings, todayOf(ctx))));
	});

	// /bill: this month so far as a PDF. "/bill last": last month's.
	bot.command("bill", async (ctx) => {
		const settings = await requireSettings(ctx);
		if (!settings) return;
		const today = todayOf(ctx);
		const wantLast = ctx.match.trim().toLowerCase() === "last";
		const month = wantLast ? await ctx.services.ledger.previousMonth(settings, today) : await ctx.services.ledger.ensureMonth(settings, today);
		if (!month) return ctx.reply("There is no data for last month yet.");
		const { bytes, fileName, report } = await ctx.services.bill.build(settings, month, today);
		const v = verdict(report);
		return ctx.replyWithDocument(new InputFile(bytes, fileName), { caption: `📄 ${v.title}: ${v.sentence}` });
	});

	// /export: every expense as a CSV file.
	bot.command("export", async (ctx) => {
		const expenses = await ctx.services.expenses.all();
		if (expenses.length === 0) return ctx.reply("You have no expenses saved yet.");
		const csv = new TextEncoder().encode(expensesToCsv(expenses));
		return ctx.replyWithDocument(new InputFile(csv, `expenses-${todayOf(ctx)}.csv`), {
			caption: `📊 ${expenses.length} expense${expenses.length === 1 ? "" : "s"}. Opens in Excel or Google Sheets.`,
		});
	});
}
