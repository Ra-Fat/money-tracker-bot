import type { Context, NextFunction } from "grammy";
import { RATE_LIMIT_PER_MINUTE } from "../../config/constants";
import { RateLimiter } from "../../lib/rate-limiter";
import { SLOW_DOWN_TEXT } from "../../views/messages";

const limiter = new RateLimiter(RATE_LIMIT_PER_MINUTE, 60_000);

export function resetRateLimits(): void {
	limiter.reset();
}

export async function rateLimit(ctx: Context, next: NextFunction): Promise<void> {
	const decision = limiter.check(ctx.from!.id, Date.now());
	if (decision === "allow") return next();
	if (decision === "warn") {
		if (ctx.callbackQuery) await ctx.answerCallbackQuery({ text: SLOW_DOWN_TEXT });
		else await ctx.reply(SLOW_DOWN_TEXT);
	}
}
