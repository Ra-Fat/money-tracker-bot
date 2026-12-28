import type { NextFunction } from "grammy";
import { createServices } from "../../services";
import type { BotContext } from "../context";

export function attachServices(d1: D1Database) {
	return async (ctx: BotContext, next: NextFunction): Promise<void> => {
		ctx.services = createServices(d1, ctx.from!.id);

		await ctx.services.settings.markActive();
		await next();
	};
}
