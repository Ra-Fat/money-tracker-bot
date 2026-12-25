import { Bot, webhookCallback } from "grammy";

export default {
	// Telegram sends every update (a new message, a button press, ...) as an
	// HTTP POST to this Worker. Cloudflare calls `fetch` for each one.
	async fetch(request, env): Promise<Response> {
		// env.BOT_TOKEN comes from `.dev.vars` locally and from a Cloudflare
		// secret when deployed. The token is never written in the code.
		// A new Bot object for every request: Workers keep no memory between
		// requests, so we build the bot fresh each time.
		const bot = new Bot(env.BOT_TOKEN);

		// Option A: ask Telegram "who am I?" (getMe) before handling the update.
		await bot.init();

		// Our only rule for now: answer any message with "hello".
		bot.on("message", (ctx) => ctx.reply("hello"));

		// webhookCallback turns grammY into a request handler:
		// it reads the JSON update from the request, runs the rules above,
		// and returns a 200 OK so Telegram knows we got it.
		const handleUpdate = webhookCallback(bot, "cloudflare-mod");
		return handleUpdate(request);
	},
} satisfies ExportedHandler<Env>;
