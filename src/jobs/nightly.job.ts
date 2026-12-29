import { InputFile } from "grammy";
import { isDayBeforePayday } from "../domain/dates";
import { tr } from "../i18n";
import { formatNightly } from "../views/messages";
import { DeferToNextRun, type JobContext } from "./job-context";

export async function nightlyJob({ services, api, chatId, settings, today, budget, lang }: JobContext): Promise<void> {
	const lastDay = isDayBeforePayday(today, settings.payday);

	if (lastDay) {
		if (budget.billsLeft <= 0) throw new DeferToNextRun();
		budget.billsLeft--;
	}
	const [snapshot, streak] = await Promise.all([
		services.ledger.snapshot(settings, today),
		services.ledger.streak(settings, today),
	]);
	const totalSavedCents = lastDay ? await services.ledger.totalSaved() : undefined;
	await api.sendMessage(chatId, formatNightly({ snapshot, streak, totalSavedCents }, lang));
	if (lastDay) {
		const { bytes, fileName } = await services.bill.build(settings, snapshot.month, today);
		await api.sendDocument(chatId, new InputFile(bytes, fileName), { caption: tr(lang, "📄 Your monthly bill") });
	}
}
