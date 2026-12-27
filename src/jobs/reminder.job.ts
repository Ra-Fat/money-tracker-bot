// 9 PM: remind you only if nothing was logged today.
import { REMINDER_TEXT } from "../views/messages";
import { noSpendKeyboard } from "../bot/keyboards";
import type { JobContext } from "./job-context";

export async function reminderJob({ services, api, chatId, today }: JobContext): Promise<void> {
	if (await services.expenses.hasLoggedOn(today)) return;
	await api.sendMessage(chatId, REMINDER_TEXT, { reply_markup: noSpendKeyboard(today) });
}
