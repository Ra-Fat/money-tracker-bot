import type { Context, NextFunction } from "grammy";

export async function privateChatOnly(ctx: Context, next: NextFunction): Promise<void> {
	if (!ctx.from || ctx.from.is_bot) return;
	if (ctx.chat && ctx.chat.type !== "private") return;
	await next();
}
