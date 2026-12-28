// What every scheduled job receives, for ONE user.
import type { Api } from "grammy";
import type { Settings } from "../models";
import type { Services } from "../services";

export interface JobContext {
	services: Services;
	api: Api; // for sending only
	chatId: string; // in a private chat, the chat id is your user id
	settings: Settings;
	today: string; // Phnom Penh date the job is for
}
