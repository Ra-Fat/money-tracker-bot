import { Bot, webhookCallback } from "grammy";
import { formatErrors, formatParsedReply, HELP_TEXT } from "./format";
import { parseMessage } from "./parse";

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

		// 2. Gate #1, "is this really Telegram?"
		// When we set the webhook, we gave Telegram WEBHOOK_SECRET. Telegram puts
		// it in this header on every request. Fakes don't know it, so: 401.
		// This runs BEFORE we create the bot, so fake requests cost us nothing.
		const givenSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
		if (!safeEqual(givenSecret, env.WEBHOOK_SECRET)) {
			return new Response("Unauthorized", { status: 401 });
		}

		// env.BOT_TOKEN comes from `.dev.vars` locally and from a Cloudflare
		// secret when deployed. The token is never written in the code.
		// A new Bot object for every request: Workers keep no memory between
		// requests, so we build the bot fresh each time.
		const bot = new Bot(env.BOT_TOKEN);

		// Ask Telegram "who am I?" (getMe) before handling the update.
		await bot.init();

		// 3. Gate #2, "is this my owner?" Runs first for EVERY update.
		// ctx.from.id is the sender's permanent numeric Telegram user ID.
		// env.OWNER_ID is a string (secrets are always text), so compare as text.
		// If it's not you, we return without calling next(): the update stops
		// here, nothing is replied, and the stranger learns nothing.
		bot.use(async (ctx, next) => {
			if (String(ctx.from?.id) !== env.OWNER_ID.trim()) return;
			await next(); // it's you: continue to the rules below
		});

		// 4. The rules. grammY tries them top to bottom; the first that matches wins.

		// /start -> how to use the bot.
		bot.command("start", (ctx) => ctx.reply(HELP_TEXT));

		// Any other text message.
		bot.on("message:text", (ctx) => {
			const text = ctx.message.text;

			// Commands we haven't built yet (/today, /month, ...) are not expenses.
			if (text.startsWith("/")) {
				return ctx.reply("I don't know that command yet. Send /start to see what I can do.");
			}

			// Text -> parseMessage (src/parse.ts) -> reply text (src/format.ts).
			const result = parseMessage(text);
			return ctx.reply(result.ok ? formatParsedReply(result.expenses) : formatErrors(result.errors));
		});

		// Stickers, photos, voice... anything that isn't text.
		bot.on("message", (ctx) => ctx.reply("Please send text, for example: lunch 8000r"));

		// webhookCallback turns grammY into a request handler:
		// it reads the JSON update from the request, runs the rules above,
		// and returns a 200 OK so Telegram knows we got it.
		const handleUpdate = webhookCallback(bot, "cloudflare-mod");
		return handleUpdate(request);
	},
} satisfies ExportedHandler<Env>;
