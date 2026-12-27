// /today, /month and /bill: read-only views of your spending.

import { InputFile, type Bot } from "grammy";
import type { Services } from "../../services";
import { verdict } from "../../views/bill.view";
import { formatMonth, formatToday } from "../../views/messages";
import { requireSettings, todayOf } from "../context";

export function registerReportController(bot: Bot, services: Services): void {
	bot.command("today", async (ctx) => {
		const settings = await requireSettings(ctx, services);
		if (!settings) return;
		const { expenses, snapshot } = await services.expenses.today(settings, todayOf(ctx));
		return ctx.reply(formatToday(expenses, snapshot));
	});

	bot.command("month", async (ctx) => {
		const settings = await requireSettings(ctx, services);
		if (!settings) return;
		return ctx.reply(formatMonth(await services.ledger.snapshot(settings, todayOf(ctx))));
	});

	// /bill: this month so far as a PDF. "/bill last": last month's.
	bot.command("bill", async (ctx) => {
		const settings = await requireSettings(ctx, services);
		if (!settings) return;
		const today = todayOf(ctx);
		const wantLast = ctx.match.trim().toLowerCase() === "last";
		const month = wantLast ? await services.ledger.previousMonth(settings, today) : await services.ledger.ensureMonth(settings, today);
		if (!month) return ctx.reply("There is no data for last month yet.");
		const { bytes, fileName, report } = await services.bill.build(settings, month, today);
		const v = verdict(report);
		return ctx.replyWithDocument(new InputFile(bytes, fileName), { caption: `📄 ${v.title}: ${v.sentence}` });
	});
}
