// Sends a question (with its buttons) and remembers that we're waiting for it.
// Takes the raw Api (not a ctx) so the payday job can ask questions too.

import { InlineKeyboard, type Api } from "grammy";
import type { Services } from "../services";
import { question, type Data, type Step } from "./conversation";

export async function ask(api: Api, chatId: number | string, services: Services, step: Step, data: Data, today: string): Promise<void> {
	await services.conversation.waitFor(step, data);
	const q = question(step, data, today);
	const keyboard = new InlineKeyboard();
	for (const [label, value] of q.buttons ?? []) keyboard.text(label, `conv:${value}`).row();
	await api.sendMessage(chatId, q.text, q.buttons ? { reply_markup: keyboard } : {});
}
