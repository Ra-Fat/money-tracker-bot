// 11:59 PM: today's summary. On the last day of the money month, also the
// month's result, the total saved, and the monthly bill as a PDF.
import { InputFile } from "grammy";
import { isDayBeforePayday } from "../domain/dates";
import { formatNightly } from "../views/messages";
import { DeferToNextRun, type JobContext } from "./job-context";

export async function nightlyJob({ services, api, chatId, settings, today, budget }: JobContext): Promise<void> {
	const lastDay = isDayBeforePayday(today, settings.payday);
	// Drawing a PDF costs CPU time; if this run already drew its share, this
	// person waits for the next minute (before anything is sent to them).
	if (lastDay) {
		if (budget.billsLeft <= 0) throw new DeferToNextRun();
		budget.billsLeft--;
	}
	const [snapshot, streak] = await Promise.all([
		services.ledger.snapshot(settings, today),
		services.ledger.streak(settings, today),
	]);
	const totalSavedCents = lastDay ? await services.ledger.totalSaved() : undefined;
	await api.sendMessage(chatId, formatNightly({ snapshot, streak, totalSavedCents }));
	if (lastDay) {
		const { bytes, fileName } = await services.bill.build(settings, snapshot.month, today);
		await api.sendDocument(chatId, new InputFile(bytes, fileName), { caption: "📄 Your monthly bill" });
	}
}
