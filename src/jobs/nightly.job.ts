// 11:59 PM: today's summary. On the last day of the money month, also the
// month's result, the total saved, and the monthly bill as a PDF.
import { InputFile } from "grammy";
import { isDayBeforePayday } from "../domain/dates";
import { formatNightly } from "../views/messages";
import type { JobContext } from "./job-context";

export async function nightlyJob({ services, api, chatId, settings, today }: JobContext): Promise<void> {
	const [snapshot, streak] = await Promise.all([
		services.ledger.snapshot(settings, today),
		services.ledger.streak(settings, today),
	]);
	const lastDay = isDayBeforePayday(today, settings.payday);
	const totalSavedCents = lastDay ? await services.ledger.totalSaved() : undefined;
	await api.sendMessage(chatId, formatNightly({ snapshot, streak, totalSavedCents }));
	if (lastDay) {
		const { bytes, fileName } = await services.bill.build(settings, snapshot.month, today);
		await api.sendDocument(chatId, new InputFile(bytes, fileName), { caption: "📄 Your monthly bill" });
	}
}
