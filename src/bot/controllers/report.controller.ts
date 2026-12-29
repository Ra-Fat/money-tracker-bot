import { InputFile, type Bot } from "grammy";
import { verdict } from "../../views/bill.view";
import { expensesToCsv } from "../../views/csv";
import { plural, tr } from "../../i18n";
import { formatMonth, formatToday } from "../../views/messages";
import { type BotContext, requireSettings, todayOf } from "../context";

export function registerReportController(bot: Bot<BotContext>): void {
	bot.command("today", async (ctx) => {
		const settings = await requireSettings(ctx);
		if (!settings) return;
		const { expenses, snapshot } = await ctx.services.expenses.today(settings, todayOf(ctx));
		return ctx.reply(formatToday(expenses, snapshot, ctx.lang));
	});

	bot.command("month", async (ctx) => {
		const settings = await requireSettings(ctx);
		if (!settings) return;
		const snapshot = await ctx.services.ledger.snapshot(settings, todayOf(ctx));
		const byCategory = await ctx.services.expenses.totalsByCategory(snapshot.month.periodStart, snapshot.month.periodEnd);
		return ctx.reply(formatMonth(snapshot, byCategory, ctx.lang));
	});

	bot.command("bill", async (ctx) => {
		const settings = await requireSettings(ctx);
		if (!settings) return;
		const today = todayOf(ctx);
		const wantLast = ctx.match.trim().toLowerCase() === "last";
		const month = wantLast ? await ctx.services.ledger.previousMonth(settings, today) : await ctx.services.ledger.ensureMonth(settings, today);
		if (!month) return ctx.reply(tr(ctx.lang, "There is no data for last month yet."));
		const { bytes, fileName, report } = await ctx.services.bill.build(settings, month, today);
		const v = verdict(report);
		const note = ctx.lang === "km" ? `\n${tr(ctx.lang, "(The PDF is in English.)")}` : "";
		return ctx.replyWithDocument(new InputFile(bytes, fileName), { caption: `📄 ${v.title}: ${v.sentence}${note}` });
	});

	bot.command("export", async (ctx) => {
		const expenses = await ctx.services.expenses.all();
		if (expenses.length === 0) return ctx.reply(tr(ctx.lang, "You have no expenses saved yet."));
		const csv = new TextEncoder().encode(`\uFEFF${expensesToCsv(expenses)}`);
		return ctx.replyWithDocument(new InputFile(csv, `expenses-${todayOf(ctx)}.csv`), {
			caption: tr(ctx.lang, "📊 {0}. Opens in Excel or Google Sheets.", plural(expenses.length, "expense", ctx.lang)),
		});
	});
}
