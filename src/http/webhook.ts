// Every HTTP request to the Worker's URL comes here first.

import { webhookCallback } from "grammy";
import { createBot } from "../bot/create-bot";
import { createServices } from "../services";
import { safeEqual } from "./security";

export async function handleRequest(request: Request, env: Env): Promise<Response> {
	// A browser visit: show a simple page instead of an error.
	if (request.method === "GET") return new Response("Bot is running ✅");
	// Telegram only ever sends POST. Anything else is not for us.
	if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

	// Gate #1, "is this really Telegram?" Telegram sends the secret we gave it
	// in setWebhook with every request. Fakes get 401 before we do any work.
	const givenSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
	if (!safeEqual(givenSecret, env.WEBHOOK_SECRET)) return new Response("Unauthorized", { status: 401 });

	// Build the bot (gate #2, the owner check, is its first rule), learn who we
	// are (getMe), and handle the update.
	const bot = createBot(env, createServices(env.DB));
	await bot.init();
	return webhookCallback(bot, "cloudflare-mod")(request);
}
