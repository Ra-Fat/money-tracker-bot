// Builds the bot: the owner check first, then each controller's rules.
//
// ORDER MATTERS. grammY tries rules top to bottom and stops at the first match,
// so every /command must be registered before the expense controller's
// "any text message" rule, and the "anything else" reply must be last.

import { Bot } from "grammy";
import type { Services } from "../services";
import { registerConversationController } from "./controllers/conversation.controller";
import { registerExpenseController } from "./controllers/expense.controller";
import { registerHistoryController } from "./controllers/history.controller";
import { registerReportController } from "./controllers/report.controller";
import { registerSettingsController } from "./controllers/settings.controller";
import { registerSuggestController } from "./controllers/suggest.controller";
import { ownerOnly } from "./middleware/owner.middleware";

export function createBot(env: Env, services: Services): Bot {
	const bot = new Bot(env.BOT_TOKEN);

	bot.use(ownerOnly(env.OWNER_ID));

	registerConversationController(bot, services); // /start /setup /cancel + question buttons
	registerSuggestController(bot, services); // /suggest + "Use these"
	registerSettingsController(bot, services); // /salary /save /limit /rate
	registerReportController(bot, services); // /today /month /bill
	registerHistoryController(bot, services); // /clear
	registerExpenseController(bot, services); // any other text = expenses, Undo, Spent nothing

	// Stickers, photos, voice... anything that isn't text.
	bot.on("message", (ctx) => ctx.reply("Please send text, for example: lunch 8000r"));

	return bot;
}
