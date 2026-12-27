// The Worker's entry point. Cloudflare calls:
//   fetch     for every HTTP request (Telegram's webhook)  -> http/webhook.ts
//   scheduled at the cron times in wrangler.jsonc           -> jobs/scheduler.ts

import { handleRequest } from "./http/webhook";
import { runScheduled } from "./jobs/scheduler";

export default {
	fetch: (request, env) => handleRequest(request, env),

	// waitUntil keeps the Worker alive until the messages are sent.
	async scheduled(controller, env, ctx): Promise<void> {
		ctx.waitUntil(runScheduled(controller.cron, controller.scheduledTime, env));
	},
} satisfies ExportedHandler<Env>;
