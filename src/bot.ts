// The bot's rules: what to do with each kind of message or button press.
// index.ts creates the bot with createBot() after the security gates pass.

import { Bot, InlineKeyboard, InputFile, type Api, type Context } from "grammy";
import { answer, isSetupStep, isStep, looksLikeAnswer, ordinal, question, type Data, type Step } from "./conversation";
import { daysBetween, periodFor, phnomPenhDate } from "./dates";
import * as db from "./db";
import { formatErrors, formatMonth, formatSavedReply, formatStatus, formatToday, formatUndone, HELP_TEXT, usd } from "./format";
import { buildBill, ensureMonth, getPreviousMonth, getSnapshot, toNewExpenses } from "./ledger";
import { verdict } from "./report";
import { DEFAULT_RIEL_PER_DOLLAR, toUsdCents } from "./money";
import { parseAmount, parseMessage } from "./parse";

// When you acted. For a message: when it was sent (Telegram gives seconds
// since 1970, UTC). For a button tap: now. (ctx.msg on a button tap is the OLD
// message the button belongs to, so its date would be wrong.)
function messageTime(ctx: Context): Date {
	if (ctx.callbackQuery) return new Date();
	const seconds = ctx.message?.date;
	return seconds ? new Date(seconds * 1000) : new Date();
}

// Sends a question (with its buttons) and remembers that we're waiting for it.
// Takes the raw Api (not a ctx) so the payday job in schedule.ts can use it too.
export async function ask(api: Api, chatId: number | string, env: Env, step: Step, data: Data, today: string): Promise<void> {
	await db.setConversation(env.DB, { step, data }, new Date().toISOString());
	const q = question(step, data, today);
	const keyboard = new InlineKeyboard();
	for (const [label, value] of q.buttons ?? []) keyboard.text(label, `conv:${value}`).row();
	await api.sendMessage(chatId, q.text, q.buttons ? { reply_markup: keyboard } : {});
}

export function createBot(env: Env): Bot {
	const bot = new Bot(env.BOT_TOKEN);

	// Gate #2, "is this my owner?" Runs first for EVERY update (messages AND
	// button presses). Not you -> stop here, reply nothing.
	bot.use(async (ctx, next) => {
		if (String(ctx.from?.id) !== env.OWNER_ID.trim()) return;
		await next();
	});

	// ---------------------------------------------------------------- helpers

	// Most commands need setup to be done first.
	async function requireSettings(ctx: Context): Promise<db.Settings | null> {
		const settings = await db.getSettings(env.DB);
		if (!settings) await ctx.reply("Let's set you up first. Send /start.");
		return settings;
	}

	function startSetup(ctx: Context): Promise<void> {
		return ask(ctx.api, ctx.chat!.id, env, "setup:salary", {}, phnomPenhDate(messageTime(ctx)));
	}

	// Applies one answer to the question we're waiting for.
	async function handleAnswer(ctx: Context, step: Step, data: Data, text: string): Promise<void> {
		const today = phnomPenhDate(messageTime(ctx));
		if (text.trim().toLowerCase() === "cancel" && !isSetupStep(step)) {
			await db.clearConversation(env.DB);
			await ctx.reply("Cancelled.");
			return;
		}
		const result = answer(step, data, text);
		if (!result.ok) {
			await ctx.reply(`❌ ${result.error}`);
			return;
		}
		if (result.next) {
			await ask(ctx.api, ctx.chat!.id, env, result.next, result.data, today);
			return;
		}
		// The last answer: finish the setup or the payday questions.
		await db.clearConversation(env.DB);
		if (isSetupStep(step)) await finishSetup(ctx, result.data, today);
		else if (step === "suggest:costs") await finishSuggest(ctx, result.data);
		else await finishPayday(ctx, result.data, today);
	}

	// /suggest finished: show the suggestion with a button to apply it.
	async function finishSuggest(ctx: Context, data: Data): Promise<void> {
		const goal = Number(data.suggestedGoalCents);
		const limit = Number(data.suggestedLimitCents);
		await ctx.reply(String(data.suggestionText), {
			reply_markup: new InlineKeyboard()
				.text(`Use these: save ${usd(goal)}, limit ${usd(limit)}`, `apply:${goal}:${limit}`)
				.row()
				.text("No thanks", "apply:no"),
		});
	}

	async function finishSetup(ctx: Context, data: Data, today: string): Promise<void> {
		const settings: db.Settings = {
			salaryCents: Number(data.salaryCents),
			payday: Number(data.payday),
			savingsGoalCents: Number(data.savingsGoalCents),
			dailyLimitCents: Number(data.dailyLimitCents),
			rielPerDollar: DEFAULT_RIEL_PER_DOLLAR,
		};
		// The first month is special: it starts mid-month, so its budget is your
		// daily limit for each day left until payday, and the savings goal
		// starts from your next payday. (leftCents only exists for a setup that
		// was answering the old "money left" question during the update.)
		const period = periodFor(today, settings.payday);
		const daysLeft = daysBetween(today, period.end);
		const firstMonth: db.Month = {
			periodStart: period.start,
			periodEnd: period.end,
			budgetCents: data.leftCents !== undefined ? Number(data.leftCents) : settings.dailyLimitCents * daysLeft,
			savingsGoalCents: 0,
			isFirst: true,
		};
		// Both rows in one transaction: setup is saved completely or not at all.
		await env.DB.batch([
			db.saveSettingsStatement(env.DB, settings, new Date().toISOString()),
			db.saveMonthStatement(env.DB, firstMonth),
		]);
		await ctx.reply(
			[
				"✅ All set!",
				`Salary: ${usd(settings.salaryCents)} · payday: the ${ordinal(settings.payday)}`,
				settings.savingsGoalCents > 0
					? `Savings goal: ${usd(settings.savingsGoalCents)} a month (from your next payday)`
					: "Savings goal: none",
				`Daily limit: ${usd(settings.dailyLimitCents)}`,
				data.leftCents !== undefined
					? `Until ${period.end}: ${usd(firstMonth.budgetCents)} to spend`
					: `Until ${period.end}: ${usd(firstMonth.budgetCents)} to spend (${usd(settings.dailyLimitCents)} × ${daysLeft} day${daysLeft === 1 ? "" : "s"})`,
				"",
				"Now just send what you spend, for example: lunch 8000r",
			].join("\n"),
		);
	}

	async function finishPayday(ctx: Context, data: Data, today: string): Promise<void> {
		const settings = await db.getSettings(env.DB);
		if (!settings) return;
		const salaryCents = Number(data.salaryCents);
		const savingsGoalCents = Number(data.savingsGoalCents);
		await db.updateSetting(env.DB, "salaryCents", salaryCents);
		await db.updateSetting(env.DB, "savingsGoalCents", savingsGoalCents);
		// Update the month the question was about (saved when it was asked),
		// even if you answer a day later.
		const month = (await db.getMonth(env.DB, String(data.periodStart))) ?? (await ensureMonth(env.DB, settings, today));
		await db.saveMonth(env.DB, { ...month, budgetCents: salaryCents, savingsGoalCents });
		await ctx.reply(
			`✅ This month: salary ${usd(salaryCents)}, saving ${usd(savingsGoalCents)} → ${usd(salaryCents - savingsGoalCents)} to spend.`,
		);
	}

	// --------------------------------------------------------------- commands

	// /start: setup the first time, help afterwards.
	bot.command("start", async (ctx) => {
		if (await db.getSettings(env.DB)) return ctx.reply(HELP_TEXT);
		return startSetup(ctx);
	});

	// /setup: answer the setup questions again (expenses are kept).
	bot.command("setup", (ctx) => startSetup(ctx));

	// /suggest: get a suggested savings goal and daily limit from your costs.
	bot.command("suggest", async (ctx) => {
		const settings = await requireSettings(ctx);
		if (!settings) return;
		return ask(ctx.api, ctx.chat!.id, env, "suggest:costs", {
			salaryCents: settings.salaryCents,
			rate: settings.rielPerDollar,
		}, phnomPenhDate(messageTime(ctx)));
	});

	// /cancel: stop answering an open question (not the first setup).
	bot.command("cancel", async (ctx) => {
		const conv = await db.getConversation(env.DB);
		if (!conv) return ctx.reply("There's nothing to cancel.");
		if (isSetupStep(conv.step) && !(await db.getSettings(env.DB))) {
			return ctx.reply("Setup has to be finished before the bot can work. Send /start to begin again.");
		}
		await db.clearConversation(env.DB);
		return ctx.reply("Cancelled.");
	});

	// /clear: delete history. Step 1 picks what, step 2 confirms. Nothing is
	// deleted without the "Yes, delete" button.
	bot.command("clear", async (ctx) => {
		if (!(await requireSettings(ctx))) return;
		return ctx.reply("🗑 What do you want to delete?", {
			reply_markup: new InlineKeyboard()
				.text("Today's expenses", "clear:today").row()
				.text("This month's expenses", "clear:month").row()
				.text("All expenses", "clear:all").row()
				.text("Everything (start over)", "clear:reset").row()
				.text("Cancel", "clear:cancel"),
		});
	});

	// /bill: this month so far as a PDF. "/bill last": last month's.
	bot.command("bill", async (ctx) => {
		const settings = await requireSettings(ctx);
		if (!settings) return;
		const today = phnomPenhDate(messageTime(ctx));
		const wantLast = ctx.match.trim().toLowerCase() === "last";
		const month = wantLast ? await getPreviousMonth(env.DB, settings, today) : await ensureMonth(env.DB, settings, today);
		if (!month) return ctx.reply("There is no data for last month yet.");
		const { bytes, fileName, report } = await buildBill(env.DB, settings, month, today);
		const v = verdict(report);
		return ctx.replyWithDocument(new InputFile(bytes, fileName), { caption: `📄 ${v.title}: ${v.sentence}` });
	});

	// /today: today's expenses and status.
	bot.command("today", async (ctx) => {
		const settings = await requireSettings(ctx);
		if (!settings) return;
		const today = phnomPenhDate(messageTime(ctx));
		const [expenses, snapshot] = await Promise.all([db.getExpensesOn(env.DB, today), getSnapshot(env.DB, settings, today)]);
		return ctx.reply(formatToday(expenses, snapshot));
	});

	// /month: this money month so far.
	bot.command("month", async (ctx) => {
		const settings = await requireSettings(ctx);
		if (!settings) return;
		const snapshot = await getSnapshot(env.DB, settings, phnomPenhDate(messageTime(ctx)));
		return ctx.reply(formatMonth(snapshot));
	});

	// /salary [amount]: show or change the monthly salary.
	bot.command("salary", async (ctx) => {
		const settings = await requireSettings(ctx);
		if (!settings) return;
		const arg = ctx.match.trim();
		if (!arg) return ctx.reply(`Your salary is ${usd(settings.salaryCents)} a month.\nTo change it: /salary 600`);

		const parsed = parseAmount(arg);
		if (!parsed.ok) return ctx.reply(`❌ ${parsed.error}`);
		const cents = toCents(parsed, settings);
		const today = phnomPenhDate(messageTime(ctx));
		const month = await ensureMonth(env.DB, settings, today);
		if (!month.isFirst && month.savingsGoalCents > cents) {
			return ctx.reply(`❌ Your savings goal (${usd(month.savingsGoalCents)}) is more than that. Lower it first with /save.`);
		}
		await db.updateSetting(env.DB, "salaryCents", cents);
		// This month's budget follows the salary, except the first month, whose
		// budget is the money you had left when you set up.
		if (!month.isFirst) await db.saveMonth(env.DB, { ...month, budgetCents: cents });
		const note = month.isFirst ? "\nIt applies from your next payday (this first month uses the money you had left)." : "";
		const snapshot = await getSnapshot(env.DB, { ...settings, salaryCents: cents }, today);
		return ctx.reply(`✅ Salary is now ${usd(cents)}.${note}\n\n${formatStatus(snapshot)}`);
	});

	// /save [amount]: show or change the savings goal (0 = none).
	bot.command("save", async (ctx) => {
		const settings = await requireSettings(ctx);
		if (!settings) return;
		const today = phnomPenhDate(messageTime(ctx));
		const month = await ensureMonth(env.DB, settings, today);
		const arg = ctx.match.trim();
		if (!arg) {
			return ctx.reply(`This month's savings goal is ${usd(month.savingsGoalCents)}.\nTo change it: /save 100 (or /save 0 for none)`);
		}
		const parsed = parseAmount(arg, true);
		if (!parsed.ok) return ctx.reply(`❌ ${parsed.error}`);
		const cents = toCents(parsed, settings);
		if (cents > month.budgetCents) {
			return ctx.reply(`❌ The goal can't be more than this month's budget (${usd(month.budgetCents)}).`);
		}
		await db.updateSetting(env.DB, "savingsGoalCents", cents);
		await db.saveMonth(env.DB, { ...month, savingsGoalCents: cents });
		const snapshot = await getSnapshot(env.DB, settings, today);
		return ctx.reply(`✅ Savings goal is now ${usd(cents)} this month.\n\n${formatStatus(snapshot)}`);
	});

	// /limit [amount]: show or change the daily limit.
	bot.command("limit", async (ctx) => {
		const settings = await requireSettings(ctx);
		if (!settings) return;
		const arg = ctx.match.trim();
		if (!arg) return ctx.reply(`Your daily limit is ${usd(settings.dailyLimitCents)}.\nTo change it: /limit 12`);
		const parsed = parseAmount(arg);
		if (!parsed.ok) return ctx.reply(`❌ ${parsed.error}`);
		const cents = toCents(parsed, settings);
		await db.updateSetting(env.DB, "dailyLimitCents", cents);
		const today = phnomPenhDate(messageTime(ctx));
		const snapshot = await getSnapshot(env.DB, { ...settings, dailyLimitCents: cents }, today);
		return ctx.reply(`✅ Daily limit is now ${usd(cents)}.\n\n${formatStatus(snapshot)}`);
	});

	// /rate [riel]: show or change how many riel make $1.
	bot.command("rate", async (ctx) => {
		const settings = await requireSettings(ctx);
		if (!settings) return;
		const arg = ctx.match.trim().replaceAll(",", "");
		if (!arg) {
			return ctx.reply(`The rate is ${settings.rielPerDollar.toLocaleString("en-US")}៛ = $1.\nTo change it: /rate 4100`);
		}
		const rate = Number(arg);
		if (!/^\d+$/.test(arg) || rate < 1000 || rate > 20000) {
			return ctx.reply("❌ Send the number of riel per $1, between 1,000 and 20,000. Example: /rate 4100");
		}
		await db.updateSetting(env.DB, "rielPerDollar", rate);
		return ctx.reply(
			`✅ New riel expenses now use ${rate.toLocaleString("en-US")}៛ = $1.\nPast expenses keep the rate they were saved with.`,
		);
	});

	// ------------------------------------------------------------ text messages

	bot.on("message:text", async (ctx) => {
		const text = ctx.message.text;
		if (text.startsWith("/")) {
			return ctx.reply("I don't know that command. Send /start to see what I can do.");
		}

		// Waiting for an answer?
		const conv = await db.getConversation(env.DB);
		if (conv && isStep(conv.step)) {
			// During setup and /suggest, every message is an answer.
			if (isSetupStep(conv.step) || conv.step === "suggest:costs") {
				return handleAnswer(ctx, conv.step, conv.data as Data, text);
			}
			// During the payday questions, amounts are answers; anything else
			// (like "lunch 3") is still saved as an expense.
			if (looksLikeAnswer(text)) return handleAnswer(ctx, conv.step, conv.data as Data, text);
		}

		const settings = await requireSettings(ctx);
		if (!settings) return;

		// 1. Read the message (all or nothing).
		const parsed = parseMessage(text);
		if (!parsed.ok) return ctx.reply(formatErrors(parsed.errors));

		// 2. Turn it into rows: Phnom Penh date, rate, converted cents.
		const sentAt = messageTime(ctx);
		const today = phnomPenhDate(sentAt);
		const rows = toNewExpenses(parsed.expenses, settings, today, sentAt.toISOString());

		// 3. Save every line under ONE batch id, in one transaction.
		const batchId = crypto.randomUUID();
		await db.insertExpenses(env.DB, rows, batchId);

		// 4. Reply with what was saved, today's status, and an Undo button that
		//    carries the batch id ("undo:<id>", well under Telegram's 64-byte limit).
		const snapshot = await getSnapshot(env.DB, settings, today);
		return ctx.reply(formatSavedReply(rows, snapshot), {
			reply_markup: new InlineKeyboard().text("↩️ Undo", `undo:${batchId}`),
		});
	});

	// ----------------------------------------------------------------- buttons

	// Undo button: delete that message's batch, then update the message.
	bot.callbackQuery(/^undo:(.+)$/, async (ctx) => {
		const batchId = ctx.match[1] ?? "";
		const removed = await db.deleteBatch(env.DB, batchId);
		if (removed === 0) {
			return ctx.answerCallbackQuery({ text: "Already undone." });
		}
		await ctx.answerCallbackQuery({ text: "Undone." });

		const settings = await db.getSettings(env.DB);
		if (!settings) return;
		const snapshot = await getSnapshot(env.DB, settings, phnomPenhDate(new Date()));
		// Replace the message text and remove the button (no double undo).
		return ctx.editMessageText(formatUndone(removed, snapshot));
	});

	// "Spent nothing today" button from the 9 PM reminder.
	bot.callbackQuery(/^nospend:(\d{4}-\d{2}-\d{2})$/, async (ctx) => {
		const date = ctx.match[1] ?? "";
		await db.markNoSpend(env.DB, date, new Date().toISOString());
		await ctx.answerCallbackQuery({ text: "Nice!" });
		return ctx.editMessageText("🙌 Marked as a no-spend day. Your streak continues!");
	});

	// /clear step 2: say exactly what will be deleted and ask to confirm. The
	// confirm button carries the exact dates, so tapping it tomorrow can't
	// delete a different "today".
	bot.callbackQuery(/^clear:(today|month|all|reset|cancel)$/, async (ctx) => {
		await ctx.answerCallbackQuery();
		const scope = ctx.match[1];
		if (scope === "cancel") return ctx.editMessageText("OK, nothing was deleted.");
		const settings = await db.getSettings(env.DB);
		if (!settings) return;
		const today = phnomPenhDate(messageTime(ctx));
		let start = "0000-01-01";
		let end = "9999-12-31";
		let what = "ALL your expenses";
		if (scope === "today") {
			start = end = today;
			what = `today's expenses (${today})`;
		} else if (scope === "month") {
			const month = await ensureMonth(env.DB, settings, today);
			start = month.periodStart;
			end = month.periodEnd;
			what = `this month's expenses (${start} to ${end})`;
		}
		const keyboard = new InlineKeyboard().text("Yes, delete", `clear!:${start}:${end}`).text("Cancel", "clear:cancel");
		if (scope === "reset") {
			return ctx.editMessageText(
				"⚠️ Delete EVERYTHING: all expenses, months and your settings? You will answer the setup questions again. This can't be undone.",
				{ reply_markup: new InlineKeyboard().text("Yes, delete everything", "clear!:reset").text("Cancel", "clear:cancel") },
			);
		}
		const count = await db.countExpensesBetween(env.DB, start, end);
		if (count === 0) return ctx.editMessageText(`There's nothing to delete in ${what}.`);
		return ctx.editMessageText(
			`⚠️ Delete ${count} expense${count === 1 ? "" : "s"}: ${what}? This can't be undone.`,
			{ reply_markup: keyboard },
		);
	});

	// /clear confirmed.
	bot.callbackQuery(/^clear!:(?:(\d{4}-\d{2}-\d{2}):(\d{4}-\d{2}-\d{2})|reset)$/, async (ctx) => {
		await ctx.answerCallbackQuery();
		if (!ctx.match[1]) {
			await db.deleteEverything(env.DB);
			return ctx.editMessageText("🗑 Everything was deleted. Send /start to set up again.");
		}
		const removed = await db.deleteHistoryBetween(env.DB, ctx.match[1], ctx.match[2]!);
		return ctx.editMessageText(`🗑 Deleted ${removed} expense${removed === 1 ? "" : "s"}.`);
	});

	// "Use these" from /suggest: apply the suggested goal and limit.
	bot.callbackQuery(/^apply:(?:(\d+):(\d+)|no)$/, async (ctx) => {
		await ctx.answerCallbackQuery();
		await ctx.editMessageReplyMarkup(); // remove the buttons
		if (!ctx.match[1]) return ctx.reply("OK, nothing changed.");
		const settings = await db.getSettings(env.DB);
		if (!settings) return;
		const goal = Number(ctx.match[1]);
		const limit = Number(ctx.match[2]);
		const today = phnomPenhDate(messageTime(ctx));
		const month = await ensureMonth(env.DB, settings, today);
		await db.updateSetting(env.DB, "savingsGoalCents", goal);
		await db.updateSetting(env.DB, "dailyLimitCents", limit);
		let note = "";
		if (month.isFirst || goal > month.budgetCents) {
			note = "\nThe savings goal starts from your next payday.";
		} else {
			await db.saveMonth(env.DB, { ...month, savingsGoalCents: goal });
		}
		const snapshot = await getSnapshot(env.DB, { ...settings, dailyLimitCents: limit }, today);
		return ctx.reply(`✅ Savings goal ${usd(goal)}, daily limit ${usd(limit)}.${note}\n\n${formatStatus(snapshot)}`);
	});

	// Question buttons (Skip, Same, ...): treated exactly like typing the answer.
	bot.callbackQuery(/^conv:(.+)$/, async (ctx) => {
		const conv = await db.getConversation(env.DB);
		if (!conv || !isStep(conv.step)) {
			return ctx.answerCallbackQuery({ text: "That question is already answered." });
		}
		await ctx.answerCallbackQuery();
		await ctx.editMessageReplyMarkup(); // remove the buttons from the old question
		return handleAnswer(ctx, conv.step, conv.data as Data, ctx.match[1] ?? "");
	});

	// Stickers, photos, voice... anything that isn't text.
	bot.on("message", (ctx) => ctx.reply("Please send text, for example: lunch 8000r"));

	return bot;
}

// An amount answer (USD cents or riel) in US cents, at the current rate.
function toCents(parsed: { amount: number; currency: "USD" | "KHR" }, settings: db.Settings): number {
	return toUsdCents(parsed.amount, parsed.currency, settings.rielPerDollar);
}
