import { ask } from "../bot/ask";
import { isPayday } from "../domain/dates";
import type { JobContext } from "./job-context";

export async function paydayJob({ services, api, chatId, settings, today, lang }: JobContext): Promise<void> {
	if (!isPayday(today, settings.payday)) return;
	const month = await services.ledger.ensureMonth(settings, today);
	if (month.isFirst) return;
	await ask(api, chatId, services, "payday:salary", {
		periodStart: month.periodStart,
		currentSalaryCents: month.budgetCents,
		currentGoalCents: month.savingsGoalCents,
	}, today, lang);
}
