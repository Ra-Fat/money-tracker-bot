import { reminderText } from "../views/messages";
import { noSpendKeyboard } from "../bot/keyboards";
import type { JobContext } from "./job-context";

export async function reminderJob({ services, api, chatId, today, lang }: JobContext): Promise<void> {
	if (await services.expenses.hasLoggedOn(today)) return;
	await api.sendMessage(chatId, reminderText(lang), { reply_markup: noSpendKeyboard(today, lang) });
}
