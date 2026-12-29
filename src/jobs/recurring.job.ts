import { undoKeyboard } from "../bot/keyboards";
import { formatRecurringLogged } from "../views/messages";
import type { JobContext } from "./job-context";

export async function recurringJob({ services, api, chatId, settings, today, lang }: JobContext): Promise<void> {
	const result = await services.recurring.logDue(settings, today);
	if (!result) return;
	await api.sendMessage(chatId, formatRecurringLogged(result.rows, result.snapshot, lang), { reply_markup: undoKeyboard(result.batchId, lang) });
}
