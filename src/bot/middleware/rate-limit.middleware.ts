import type { Context, NextFunction } from "grammy";
import { RATE_LIMIT_PER_MINUTE } from "../../config/constants";
import { RateLimiter } from "../../lib/rate-limiter";
import { slowDownText } from "../../views/messages";
import { telegramLanguage } from "../context";

const limiter = new RateLimiter(RATE_LIMIT_PER_MINUTE, 60_000);

export function resetRateLimits(): void {
	limiter.reset();
}

export async function rateLimit(ctx: Context, next: NextFunction): Promise<void> {
	const decision = limiter.check(ctx.from!.id, Date.now());
	if (decision === "allow") return next();
	if (decision === "warn") {
		const text = slowDownText(telegramLanguage(ctx));
		if (ctx.callbackQuery) await ctx.answerCallbackQuery({ text });
		else await ctx.reply(text);
	}
}
