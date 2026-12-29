import type { Category } from "../models";

export const CATEGORIES: readonly Category[] = ["food", "drinks", "transport", "shopping", "bills", "other"];

export const CATEGORY_EMOJI: Record<Category, string> = {
	food: "🍚",
	drinks: "☕",
	transport: "⛽",
	shopping: "🛍",
	bills: "📱",
	other: "📦",
};

export const CATEGORY_LABEL_EN: Record<Category, string> = {
	food: "Food",
	drinks: "Drinks",
	transport: "Transport",
	shopping: "Shopping",
	bills: "Bills",
	other: "Other",
};

const KEYWORDS: Record<Exclude<Category, "other">, string[]> = {
	food: [
		"food", "lunch", "dinner", "breakfast", "brunch", "meal", "rice", "bai", "noodle", "noodles", "mee", "kuy teav",
		"soup", "bread", "num pang", "snack", "snacks", "cake", "fruit", "fruits", "market", "grocery", "groceries",
		"chicken", "pork", "beef", "fish", "egg", "eggs", "pizza", "burger", "kfc", "bbq", "dessert", "eat",
		"បាយ", "អាហារ", "មី", "គុយទាវ", "នំ", "ផ្លែឈើ", "ផ្សារ", "សាច់", "ត្រី", "ពង",
	],
	drinks: [
		"coffee", "cafe", "café", "kafe", "latte", "tea", "milk tea", "bubble tea", "boba", "juice", "water", "drink", "drinks",
		"beer", "soda", "coke", "smoothie", "milk", "amazon", "starbucks",
		"កាហ្វេ", "តែ", "ទឹក", "ស្រា", "ភេសជ្ជៈ",
	],
	transport: [
		"fuel", "gas", "petrol", "gasoline", "grab", "passapp", "tuktuk", "tuk tuk", "tuk-tuk", "taxi", "bus", "moto",
		"motorbike", "parking", "ride", "transport", "train", "flight", "ticket", "repair", "oil change",
		"សាំង", "ម៉ូតូ", "តាក់ស៊ី", "ឡាន", "ចំណត",
	],
	shopping: [
		"shopping", "shoes", "shoe", "shirt", "shirts", "clothes", "pants", "dress", "bag", "gift", "mall", "makeup",
		"cosmetics", "skincare", "watch", "phone case", "headphones", "book", "books", "toy",
		"ខោ", "អាវ", "ស្បែកជើង", "កាបូប", "កាដូ",
	],
	bills: [
		"internet", "wifi", "wi-fi", "phone", "phone bill", "mobile", "data", "top up", "topup", "top-up", "electricity",
		"electric", "water bill", "netflix", "spotify", "youtube", "icloud", "subscription", "bill", "bills", "insurance",
		"school", "tuition", "fee", "fees", "gym",
		"អ៊ីនធឺណិត", "ភ្លើង", "កាតទូរស័ព្ទ", "ទូរស័ព្ទ", "ថ្លៃសិក្សា",
	],
};

const KHMER = /[\u1780-\u17FF]/;

function matches(text: string, keyword: string): boolean {
	if (KHMER.test(keyword)) return text.includes(keyword);
	return new RegExp(`(^|[^\\p{L}\\p{N}])${keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "u").test(text);
}

export function guessCategory(description: string): Category {
	const text = description.trim().toLowerCase();
	let best: Category = "other";
	let bestLength = 0;
	for (const [category, words] of Object.entries(KEYWORDS) as [Category, string[]][]) {
		for (const word of words) {
			if (word.length > bestLength && matches(text, word)) {
				best = category;
				bestLength = word.length;
			}
		}
	}
	return best;
}

export function isCategory(value: string): value is Category {
	return (CATEGORIES as readonly string[]).includes(value);
}
