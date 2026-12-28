export interface Settings {
	salaryCents: number;
	payday: number;
	savingsGoalCents: number;
	dailyLimitCents: number;
	rielPerDollar: number;
}

export type EditableSetting = "salaryCents" | "savingsGoalCents" | "dailyLimitCents" | "rielPerDollar";
