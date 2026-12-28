import type { Api } from "grammy";
import type { Settings } from "../models";
import type { Services } from "../services";

export interface JobContext {
	services: Services;
	api: Api;
	chatId: string;
	settings: Settings;
	today: string;
	budget: RunBudget;
}

export interface RunBudget {
	billsLeft: number;
}

export class DeferToNextRun extends Error {}
