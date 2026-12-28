// Gate #2: the bot only works in a private chat with one person. Updates from
// groups and channels (or with no sender) are ignored, because every piece of
// data belongs to exactly one person: the sender.
// (Gate #1, "is this really Telegram?", is in http/webhook.ts.)

import type { Context, NextFunction } from "grammy";

export async function privateChatOnly(ctx: Context, next: NextFunction): Promise<void> {
	if (!ctx.from || ctx.from.is_bot) return;
	if (ctx.chat && ctx.chat.type !== "private") return;
	await next();
}
