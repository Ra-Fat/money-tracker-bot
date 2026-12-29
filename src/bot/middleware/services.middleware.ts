import type { NextFunction } from "grammy";
import { createServices } from "../../services";
import { type BotContext, telegramLanguage } from "../context";

export function attachServices(d1: D1Database) {
	return async (ctx: BotContext, next: NextFunction): Promise<void> => {
		ctx.services = createServices(d1, ctx.from!.id);
		const [language] = await Promise.all([ctx.services.preferences.language(), ctx.services.settings.markActive()]);
		ctx.lang = language ?? telegramLanguage(ctx);
		await next();
	};
}
