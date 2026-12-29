import { fill, type Arg, type Failure } from "../lib/message";
import { KM } from "./km";

export type Lang = "en" | "km";

export function isLang(value: unknown): value is Lang {
	return value === "en" || value === "km";
}

export function tr(lang: Lang, text: string, ...args: Arg[]): string {
	return fill(lang === "km" ? (KM[text] ?? text) : text, args);
}

export function trError(lang: Lang, f: Failure): string {
	return f.template ? tr(lang, f.template, ...(f.args ?? [])) : f.error;
}

const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const KM_MONTHS = ["មករា", "កុម្ភៈ", "មីនា", "មេសា", "ឧសភា", "មិថុនា", "កក្កដា", "សីហា", "កញ្ញា", "តុលា", "វិច្ឆិកា", "ធ្នូ"];
const EN_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const KM_DAYS = ["អាទិត្យ", "ច័ន្ទ", "អង្គារ", "ពុធ", "ព្រហស្បតិ៍", "សុក្រ", "សៅរ៍"];
export const WEEKDAY_NAMES: Record<Lang, string[]> = {
	en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
	km: ["ថ្ងៃអាទិត្យ", "ថ្ងៃច័ន្ទ", "ថ្ងៃអង្គារ", "ថ្ងៃពុធ", "ថ្ងៃព្រហស្បតិ៍", "ថ្ងៃសុក្រ", "ថ្ងៃសៅរ៍"],
};

export function prettyDate(date: string, lang: Lang = "en"): string {
	const d = new Date(`${date}T00:00:00Z`);
	const day = d.getUTCDate();
	if (lang === "km") return `${KM_DAYS[d.getUTCDay()]} ${day} ${KM_MONTHS[d.getUTCMonth()]}`;
	return `${EN_DAYS[d.getUTCDay()]}, ${EN_MONTHS[d.getUTCMonth()]} ${day}`;
}

export function ordinal(n: number, lang: Lang = "en"): string {
	if (lang === "km") return `ទី${n}`;
	const teen = n % 100 >= 11 && n % 100 <= 13;
	const suffix = teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
	return `${n}${suffix}`;
}

export function plural(n: number, word: string, lang: Lang = "en"): string {
	if (lang === "km") return `${n} ${tr(lang, word)}`;
	return `${n} ${word}${n === 1 ? "" : "s"}`;
}
