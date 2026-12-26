import { webhookCallback } from "grammy";
import { createBot } from "./bot";
import { runScheduled } from "./schedule";

// Compares two strings in "constant time": it always takes the same time,
// whether the first character is wrong or the last one. A normal `===` stops
// at the first difference, and an attacker could measure that tiny time
// difference to guess the secret one character at a time.
function safeEqual(a: string, b: string): boolean {
	const encoder = new TextEncoder();
	const x = encoder.encode(a);
	const y = encoder.encode(b);
	if (x.byteLength !== y.byteLength) return false;
	return crypto.subtle.timingSafeEqual(x, y);
}

export default {
	// Cloudflare calls `fetch` for every HTTP request that reaches our URL.
	async fetch(request, env): Promise<Response> {
		// 1. A browser visit: show a simple page instead of an error.
		if (request.method === "GET") {
			return new Response("Bot is running ✅");
		}
		// Telegram only ever sends POST. Anything else is not for us.
		if (request.method !== "POST") {
			return new Response("Method not allowed", { status: 405 });
		}

		// 2. Gate #1, "is this really Telegram?" (see Stage 3). Fakes get 401
		// before we do any work.
		const givenSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
		if (!safeEqual(givenSecret, env.WEBHOOK_SECRET)) {
			return new Response("Unauthorized", { status: 401 });
		}

		// 3. Build the bot with all its rules (src/bot.ts; gate #2, the owner
		// check, is the first rule), learn who we are (getMe), handle the update.
		const bot = createBot(env);
		await bot.init();
		return webhookCallback(bot, "cloudflare-mod")(request);
	},

	// Cloudflare calls `scheduled` at the times in wrangler.jsonc "triggers".
	// waitUntil keeps the Worker alive until the messages are sent.
	async scheduled(controller, env, ctx): Promise<void> {
		ctx.waitUntil(runScheduled(controller.cron, controller.scheduledTime, env));
	},
} satisfies ExportedHandler<Env>;
