// Models: the shapes of the data the app works with. No logic, no I/O.
// Import them from "models" so every layer agrees on the same types.
export type { Conversation } from "./conversation";
export type { Currency, Expense, NewExpense, Totals } from "./expense";
export type { Month } from "./month";
export type { EditableSetting, Settings } from "./settings";
