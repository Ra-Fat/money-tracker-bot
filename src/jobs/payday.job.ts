// 8 AM on payday: the new month starts with last month's salary and goal
// (ensureMonth carries them forward), then we ask for new ones. If you never
// answer, last month's values simply stay.
import { ask } from "../bot/ask";
import { isPayday } from "../domain/dates";
import type { JobContext } from "./job-context";

export async function paydayJob({ services, api, chatId, settings, today }: JobContext): Promise<void> {
	if (!isPayday(today, settings.payday)) return;
	const month = await services.ledger.ensureMonth(settings, today);
	if (month.isFirst) return; // you set up this very month: nothing to ask
	await ask(api, chatId, services, "payday:salary", {
		periodStart: month.periodStart, // which month the answers are for
		currentSalaryCents: month.budgetCents,
		currentGoalCents: month.savingsGoalCents,
	}, today);
}
