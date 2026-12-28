// What every scheduled job receives, for ONE user.
import type { Api } from "grammy";
import type { Settings } from "../models";
import type { Services } from "../services";

export interface JobContext {
	services: Services;
	api: Api; // for sending only
	chatId: string; // in a private chat, the chat id is the person's user id
	settings: Settings;
	today: string; // Phnom Penh date the job is for
	budget: RunBudget; // shared by everyone in this cron run
}

// Work that is limited per cron run (see MAX_BILLS_PER_RUN).
export interface RunBudget {
	billsLeft: number;
}

// Thrown by a job when this run has no budget left for this person: they are
// NOT marked as done, so the next minute's run picks them up first.
export class DeferToNextRun extends Error {}
