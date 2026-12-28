import type { Context } from "grammy";
import { phnomPenhDate } from "../domain/dates";
import type { Settings } from "../models";
import type { Services } from "../services";

export type BotContext = Context & { services: Services };

export function actionTime(ctx: Context): Date {
	if (ctx.callbackQuery) return new Date();
	const seconds = ctx.message?.date;
	return seconds ? new Date(seconds * 1000) : new Date();
}

export function todayOf(ctx: Context): string {
	return phnomPenhDate(actionTime(ctx));
}

export async function requireSettings(ctx: BotContext): Promise<Settings | null> {
	const settings = await ctx.services.settings.get();
	if (!settings) await ctx.reply("Let's set you up first. Send /start.");
	return settings;
}

export function plural(n: number, word: string): string {
	return `${n} ${word}${n === 1 ? "" : "s"}`;
}
