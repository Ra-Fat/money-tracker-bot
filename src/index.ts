import { handleRequest } from "./http/webhook";
import { runScheduled } from "./jobs/scheduler";

export default {
	fetch: (request, env) => handleRequest(request, env),

	async scheduled(controller, env, ctx): Promise<void> {
		ctx.waitUntil(runScheduled(controller.scheduledTime, env));
	},
} satisfies ExportedHandler<Env>;
