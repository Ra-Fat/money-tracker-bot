import type { Api } from "grammy";
import type { Lang } from "../i18n";
import type { Settings } from "../models";
import type { Services } from "../services";

export interface JobContext {
	services: Services;
	api: Api;
	chatId: string;
	settings: Settings;
	today: string;
	budget: RunBudget;
	lang: Lang;
}

export interface RunBudget {
	billsLeft: number;
}

export class DeferToNextRun extends Error {}
