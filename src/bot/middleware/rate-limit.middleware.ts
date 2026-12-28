// Gate #3: one person can't flood the bot (and use up the free plan for
// everyone). Over the limit, we answer once with "slow down" and ignore the
// rest until the minute is over. Runs before any database call.

import type { Context, NextFunction } from "grammy";
import { RATE_LIMIT_PER_MINUTE } from "../../config/constants";
import { RateLimiter } from "../../lib/rate-limiter";
import { SLOW_DOWN_TEXT } from "../../views/messages";

// Module level: shared by every update this Worker instance handles.
const limiter = new RateLimiter(RATE_LIMIT_PER_MINUTE, 60_000);

// For tests: start every test with no counts.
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
