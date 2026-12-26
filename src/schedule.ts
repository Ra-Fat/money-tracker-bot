// The scheduled messages. Cloudflare's Cron Triggers call index.ts `scheduled`
// at fixed UTC times (see "triggers" in wrangler.jsonc), and we pick the job by
// its cron string. Phnom Penh is UTC+7, so:
//   9:00 PM  Phnom Penh = 14:00 UTC
//   11:59 PM Phnom Penh = 16:59 UTC
//   8:00 AM  Phnom Penh = 01:00 UTC

import { Bot, InlineKeyboard, InputFile } from "grammy";
import { ask } from "./bot";
import { isDayBeforePayday, isPayday, phnomPenhDate } from "./dates";
import * as db from "./db";
import { formatNightly, REMINDER_TEXT } from "./format";
import { buildBill, ensureMonth, getSnapshot, getStreak, getTotalSaved } from "./ledger";

export const CRONS = {
	reminder: "0 14 * * *",
	nightly: "59 16 * * *",
	payday: "0 1 * * *",
} as const;

// `scheduledTime` is when the job was SUPPOSED to run. We use it (not "now")
// so a job that starts a few seconds late at 23:59:59 still counts as today.
export async function runScheduled(cron: string, scheduledTime: number, env: Env): Promise<void> {
	const settings = await db.getSettings(env.DB);
	if (!settings) return; // not set up yet: stay quiet

	const today = phnomPenhDate(new Date(scheduledTime));
	const api = new Bot(env.BOT_TOKEN).api; // sending only, no getMe needed
	const chatId = env.OWNER_ID.trim(); // in a private chat, chat id = your user id

	switch (cron) {
		case CRONS.reminder: {
			// 9 PM: remind only if nothing was logged today.
			if (await db.hasLoggedOn(env.DB, today)) return;
			await api.sendMessage(chatId, REMINDER_TEXT, {
				reply_markup: new InlineKeyboard().text("🙌 Spent nothing today", `nospend:${today}`),
			});
			return;
		}
		case CRONS.nightly: {
			// 11:59 PM: today's summary; on the last day of the month, the result too.
			const [snapshot, streak] = await Promise.all([
				getSnapshot(env.DB, settings, today),
				getStreak(env.DB, settings, today),
			]);
			const lastDay = isDayBeforePayday(today, settings.payday);
			const totalSavedCents = lastDay ? await getTotalSaved(env.DB) : undefined;
			await api.sendMessage(chatId, formatNightly({ snapshot, streak, totalSavedCents }));
			// Last day of the money month: attach the monthly bill as a PDF.
			if (lastDay) {
				const { bytes, fileName } = await buildBill(env.DB, settings, snapshot.month, today);
				await api.sendDocument(chatId, new InputFile(bytes, fileName), { caption: "📄 Your monthly bill" });
			}
			return;
		}
		case CRONS.payday: {
			// 8 AM on payday: the new month starts with last month's salary and
			// goal (ensureMonth carries them forward), then we ask for new ones.
			// If you never answer, last month's values simply stay.
			if (!isPayday(today, settings.payday)) return;
			const month = await ensureMonth(env.DB, settings, today);
			if (month.isFirst) return; // you set up this very month: nothing to ask
			await ask(api, chatId, env, "payday:salary", {
				periodStart: month.periodStart, // which month the answers are for
				currentSalaryCents: month.budgetCents,
				currentGoalCents: month.savingsGoalCents,
			}, today);
			return;
		}
	}
}
