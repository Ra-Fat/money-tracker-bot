// One money month (payday to the day before the next payday), as stored in
// the `months` table. Each month keeps its own budget and goal, so changing
// your salary later never rewrites old months.
export interface Month {
	periodStart: string; // "YYYY-MM-DD", the payday
	periodEnd: string; // the day before the next payday
	budgetCents: number; // salary (or, the first month, limit × days left)
	savingsGoalCents: number;
	isFirst: boolean; // the partial month you set up in
}
