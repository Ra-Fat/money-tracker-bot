// Small helpers every controller uses.

import type { Context } from "grammy";
import { phnomPenhDate } from "../domain/dates";
import type { Settings } from "../models";
import type { Services } from "../services";

// grammY's Context plus this person's services (attached by
// middleware/services.middleware.ts, so every rule after it can use them).
export type BotContext = Context & { services: Services };

// When you acted. For a message: when it was sent (Telegram gives seconds
// since 1970, UTC). For a button tap: now. (ctx.msg on a button tap is the OLD
// message the button belongs to, so its date would be wrong.)
export function actionTime(ctx: Context): Date {
	if (ctx.callbackQuery) return new Date();
	const seconds = ctx.message?.date;
	return seconds ? new Date(seconds * 1000) : new Date();
}

// The Phnom Penh date of that action, "YYYY-MM-DD".
export function todayOf(ctx: Context): string {
	return phnomPenhDate(actionTime(ctx));
}

// Most commands need setup to be done first. Replies and returns null if not.
export async function requireSettings(ctx: BotContext): Promise<Settings | null> {
	const settings = await ctx.services.settings.get();
	if (!settings) await ctx.reply("Let's set you up first. Send /start.");
	return settings;
}

// "1 expense", "3 expenses".
export function plural(n: number, word: string): string {
	return `${n} ${word}${n === 1 ? "" : "s"}`;
}
