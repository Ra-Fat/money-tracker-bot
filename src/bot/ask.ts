import { InlineKeyboard, type Api } from "grammy";
import type { Lang } from "../i18n";
import type { Services } from "../services";
import { question, type Data, type Step } from "./conversation";

export async function ask(api: Api, chatId: number | string, services: Services, step: Step, data: Data, today: string, lang: Lang): Promise<void> {
	await services.conversation.waitFor(step, data);
	const q = question(step, data, today, lang);
	const keyboard = new InlineKeyboard();
	for (const [label, value] of q.buttons ?? []) keyboard.text(label, `conv:${value}`).row();
	await api.sendMessage(chatId, q.text, q.buttons ? { reply_markup: keyboard } : {});
}
