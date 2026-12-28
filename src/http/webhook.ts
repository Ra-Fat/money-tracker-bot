import { webhookCallback } from "grammy";
import { createBot } from "../bot/create-bot";
import { safeEqual } from "./security";

export async function handleRequest(request: Request, env: Env): Promise<Response> {
	if (request.method === "GET") return new Response("Bot is running ✅");

	if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

	const givenSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
	if (!safeEqual(givenSecret, env.WEBHOOK_SECRET)) return new Response("Unauthorized", { status: 401 });

	const bot = createBot(env);
	await bot.init();
	return webhookCallback(bot, "cloudflare-mod")(request);
}
