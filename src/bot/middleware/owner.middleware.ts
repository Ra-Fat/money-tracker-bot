// Gate #2, "is this my owner?" Runs first for EVERY update (messages AND
// button presses). Not you -> stop here and reply nothing.
// (Gate #1, "is this really Telegram?", is in http/webhook.ts.)

import type { Context, NextFunction } from "grammy";

export function ownerOnly(ownerId: string) {
	const owner = ownerId.trim();
	return async (ctx: Context, next: NextFunction): Promise<void> => {
		if (String(ctx.from?.id) !== owner) return;
		await next();
	};
}
