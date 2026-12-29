import { Bot } from "grammy";
import { tr } from "../i18n";
import type { BotContext } from "./context";
import { registerConversationController } from "./controllers/conversation.controller";
import { registerExpenseController } from "./controllers/expense.controller";
import { registerHistoryController } from "./controllers/history.controller";
import { registerRecurringController } from "./controllers/recurring.controller";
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

	registerConversationController(bot);
	registerSuggestController(bot);
	registerSettingsController(bot);
	registerReportController(bot);
	registerHistoryController(bot);
	registerRecurringController(bot);
	registerExpenseController(bot);

	bot.on("message", (ctx) => ctx.reply(tr(ctx.lang, "Please send text, for example: lunch 8000r")));

	return bot;
}
