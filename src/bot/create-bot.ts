// Builds the bot: three middleware steps first (private chats only, a rate
// limit, then the sender's own services), then each controller's rules.
//
// ORDER MATTERS. grammY tries rules top to bottom and stops at the first match,
// so every /command must be registered before the expense controller's
// "any text message" rule, and the "anything else" reply must be last.

import { Bot } from "grammy";
import type { BotContext } from "./context";
import { registerConversationController } from "./controllers/conversation.controller";
import { registerExpenseController } from "./controllers/expense.controller";
import { registerHistoryController } from "./controllers/history.controller";
import { registerReportController } from "./controllers/report.controller";
import { registerSettingsController } from "./controllers/settings.controller";
import { registerSuggestController } from "./controllers/suggest.controller";
import { privateChatOnly } from "./middleware/private-chat.middleware";
import { rateLimit } from "./middleware/rate-limit.middleware";
import { attachServices } from "./middleware/services.middleware";

export function createBot(env: Env): Bot<BotContext> {
	const bot = new Bot<BotContext>(env.BOT_TOKEN);

	bot.use(privateChatOnly);
	bot.use(rateLimit);
	bot.use(attachServices(env.DB));

	registerConversationController(bot); // /start /setup /cancel + question buttons
	registerSuggestController(bot); // /suggest + "Use these"
	registerSettingsController(bot); // /salary /save /limit /rate
	registerReportController(bot); // /today /month /bill
	registerHistoryController(bot); // /clear
	registerExpenseController(bot); // any other text = expenses, Undo, Spent nothing

	// Stickers, photos, voice... anything that isn't text.
	bot.on("message", (ctx) => ctx.reply("Please send text, for example: lunch 8000r"));

	return bot;
}
