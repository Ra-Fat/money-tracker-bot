// Gives every update the sender's OWN services: their database session is
// built with their Telegram user id, so every query below this point only
// sees their rows. The id comes from Telegram, not from anything typed, so
// nobody can ask for someone else's data.

import type { NextFunction } from "grammy";
import { createServices } from "../../services";
import type { BotContext } from "../context";

export function attachServices(d1: D1Database) {
	return async (ctx: BotContext, next: NextFunction): Promise<void> => {
		ctx.services = createServices(d1, ctx.from!.id);
		// They wrote to us, so they haven't blocked the bot (any more).
		await ctx.services.settings.markActive();
		await next();
	};
}
