// Your settings, as stored in the `settings` table (one row).
export interface Settings {
	salaryCents: number;
	payday: number; // day of the month, 1..31
	savingsGoalCents: number;
	dailyLimitCents: number;
	rielPerDollar: number;
}

// The settings a command is allowed to change one at a time.
export type EditableSetting = "salaryCents" | "savingsGoalCents" | "dailyLimitCents" | "rielPerDollar";
