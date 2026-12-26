// The bot's rules: what to do with each kind of message or button press.
// index.ts creates the bot with createBot() after the security gates pass.

import { Bot, InlineKeyboard, type Context } from "grammy";
import { phnomPenhDate } from "./dates";
import * as db from "./db";
import { formatErrors, formatSavedReply, formatUndone, HELP_TEXT } from "./format";
import { getSnapshot, toNewExpenses } from "./ledger";
import { parseMessage } from "./parse";

// When a message was sent: Telegram gives seconds since 1970 (UTC).
function messageTime(ctx: Context): Date {
	const seconds = ctx.msg?.date;
	return seconds ? new Date(seconds * 1000) : new Date();
}

export function createBot(env: Env): Bot {
	const bot = new Bot(env.BOT_TOKEN);

	// Gate #2, "is this my owner?" Runs first for EVERY update (messages AND
	// button presses). Not you -> stop here, reply nothing.
	bot.use(async (ctx, next) => {
		if (String(ctx.from?.id) !== env.OWNER_ID.trim()) return;
		await next();
	});

	// /start -> how to use the bot.
	bot.command("start", (ctx) => ctx.reply(HELP_TEXT));

	// Any other text message: expenses.
	bot.on("message:text", async (ctx) => {
		const text = ctx.message.text;
		if (text.startsWith("/")) {
			return ctx.reply("I don't know that command. Send /start to see what I can do.");
		}

		const settings = await db.getSettings(env.DB);
		if (!settings) {
			return ctx.reply("Let's set you up first. Send /start.");
		}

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

	// Stickers, photos, voice... anything that isn't text.
	bot.on("message", (ctx) => ctx.reply("Please send text, for example: lunch 8000r"));

	return bot;
}
