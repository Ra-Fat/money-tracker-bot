import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBot } from "../../src/bot/create-bot";
import { resetRateLimits } from "../../src/bot/middleware/rate-limit.middleware";
import { Database } from "../../src/db/database";
import { runScheduled } from "../../src/jobs/scheduler";

const OWNER = 1;
const db = new Database(env.DB, OWNER);

interface Call { method: string; body: Record<string, any> }
let sent: Call[] = [];

beforeEach(() => {
	sent = [];
	resetRateLimits();
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		const url = String(input instanceof Request ? input.url : input);
		const method = url.split("/").pop() ?? "";

		let body: Record<string, any> = {};
		try {
			body = init?.body ? JSON.parse(String(init.body)) : {};
		} catch {
			body = { multipart: true };
		}
		sent.push({ method, body });
		const result = method === "sendMessage" || method === "editMessageText"
			? { message_id: 1, date: 0, chat: { id: 1, type: "private" }, text: body.text }
			: true;
		return new Response(JSON.stringify({ ok: true, result }), { headers: { "content-type": "application/json" } });
	});
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.useRealTimers();
});

let updateId = 0;

const DEC_26_NOON = Date.UTC(2026, 11, 26, 5, 0, 0) / 1000;

function bot() {
	const b = createBot(env);
	b.botInfo = { id: 99, is_bot: true, first_name: "Test", username: "test_bot", can_join_groups: false, can_read_all_group_messages: false, supports_inline_queries: false, can_connect_to_business: false, has_main_web_app: false } as any;
	return b;
}

async function send(text: string, from = OWNER, date = DEC_26_NOON, chatType = "private") {
	const entities = text.startsWith("/") ? [{ type: "bot_command", offset: 0, length: text.split(" ")[0]!.length }] : undefined;
	await bot().handleUpdate({
		update_id: ++updateId,
		message: { message_id: updateId, date, chat: { id: from, type: chatType, first_name: "U" }, from: { id: from, is_bot: false, first_name: "U" }, text, entities },
	} as any);
}

async function tap(data: string, from = OWNER) {
	await bot().handleUpdate({
		update_id: ++updateId,
		callback_query: { id: String(updateId), chat_instance: "x", data, from: { id: from, is_bot: false, first_name: "U" }, message: { message_id: 5, date: DEC_26_NOON, chat: { id: from, type: "private", first_name: "U" }, text: "q" } },
	} as any);
}

const lastText = () => [...sent].reverse().find((c) => c.method === "sendMessage" || c.method === "editMessageText")?.body.text as string;

async function start(from = OWNER, lang = "en") {
	await send("/start", from);
	await tap(`lang:${lang}`, from);
}

async function setUp(from = OWNER) {
	await start(from);
	for (const answer of ["500", "25", "100", "10"]) await send(answer, from);
}

describe("setup, expenses and Undo", () => {
	it("ignores group chats", async () => {
		await send("/start", OWNER, DEC_26_NOON, "group");
		expect(sent).toEqual([]);
	});

	it("asks the 4 questions and saves settings + the first month (limit × days left)", async () => {
		await setUp();
		expect(lastText()).toContain("✅ All set!");
		expect(lastText()).toContain("$300.00 to spend ($10.00 × 30 days)");
		expect(await db.settings.get()).toMatchObject({ salaryCents: 50000, payday: 25, savingsGoalCents: 10000, dailyLimitCents: 1000 });
		expect(await db.months.get("2026-12-25")).toMatchObject({ budgetCents: 30000, savingsGoalCents: 0, isFirst: true });
		expect(await db.conversation.get()).toBeNull();
	});

	it("the Skip button answers the savings question", async () => {
		await start();
		await send("500");
		await send("25");
		await tap("conv:skip");
		expect(lastText()).toContain("4/4");
	});

	it("saves a multi-line message, shows status and Undo, and undoes it", async () => {
		await setUp();
		await send("lunch 8000r\ncoffee 1.5\nbig shoes 25");
		const reply = sent.at(-1)!;
		expect(reply.body.text).toContain("✅ Saved");
		expect(reply.body.text).toContain("🟢 Today: $3.50 of $10.00 · $6.50 left today");
		expect(reply.body.text).toContain("Big today: $25.00");
		const undoData = reply.body.reply_markup.inline_keyboard[0][0].callback_data as string;
		expect(undoData).toMatch(/^undo:/);
		expect((await db.expenses.listOn("2026-12-26")).length).toBe(3);

		await tap(undoData);
		expect(lastText()).toContain("↩️ Undone: removed 3 expenses.");
		expect(await db.expenses.listOn("2026-12-26")).toEqual([]);
	});

	it("saves nothing when a line is wrong", async () => {
		await setUp();
		await send("lunch 8000r\ncofee");
		expect(lastText()).toContain("❌ Line 2");
		expect(await db.expenses.listOn("2026-12-26")).toEqual([]);
	});

	it("an expense at 6:30 AM Phnom Penh counts for that day, not the UTC day", async () => {
		await setUp();
		await send("breakfast 2", OWNER, Date.UTC(2026, 11, 26, 23, 30) / 1000);
		expect((await db.expenses.listOn("2026-12-27")).length).toBe(1);
	});
});

describe("savings suggestion", () => {
	it("setup: Help me decide -> costs -> suggested goal and limit buttons", async () => {
		await start();
		await send("500");
		await send("25");
		await tap("conv:suggest");
		await send("4");
		await send("6");
		await send("5");
		expect(lastText()).toContain("✅ Suggested savings goal: $230.00");
		await tap("conv:230");
		await tap("conv:6");
		expect(await db.settings.get()).toMatchObject({ savingsGoalCents: 23000, dailyLimitCents: 600 });
	});

	it("/suggest then 'Use these' updates the goal and limit; costs aren't saved as expenses", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2027-01-25T02:00:00Z"));
		await setUp();
		await runScheduled(Date.parse("2027-01-25T01:00:00Z"), env);
		await send("/cancel", OWNER, Date.UTC(2027, 0, 25, 2) / 1000);
		await send("/suggest", OWNER, Date.UTC(2027, 0, 25, 2) / 1000);
		await send("4", OWNER, Date.UTC(2027, 0, 25, 2) / 1000);
		await tap("conv:none");
		await tap("conv:none");
		const reply = sent.at(-1)!;
		const apply = reply.body.reply_markup.inline_keyboard[0][0].callback_data as string;
		expect(apply).toMatch(/^apply:\d+:\d+$/);
		expect(await db.expenses.listOn("2027-01-25")).toEqual([]);
		await tap(apply);
		const settings = await db.settings.get();
		expect(settings!.savingsGoalCents).toBe(Number(apply.split(":")[1]));
		expect((await db.months.get("2027-01-25"))!.savingsGoalCents).toBe(settings!.savingsGoalCents);
		vi.useRealTimers();
	});

	it("Cancel on /suggest returns to normal", async () => {
		await setUp();
		await send("/suggest");
		await tap("conv:cancel");
		expect(await db.conversation.get()).toBeNull();
		await send("lunch 2");
		expect(lastText()).toContain("✅ Saved");
	});
});

describe("/clear", () => {
	it("asks what, then confirms with the exact count, then deletes only that range", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-26T05:00:00Z"));
		await setUp();
		await send("lunch 2\ncoffee 1");
		await send("dinner 5", OWNER, Date.UTC(2026, 11, 25, 5) / 1000);
		await send("/clear");
		await tap("clear:today");
		const confirm = sent.at(-1)!;
		expect(confirm.body.text).toContain("Delete 2 expenses: today's expenses (2026-12-26)");
		const yes = confirm.body.reply_markup.inline_keyboard[0][0].callback_data;
		expect(yes).toBe("clear!:2026-12-26:2026-12-26");
		await tap(yes);
		expect(lastText()).toContain("🗑 Deleted 2 expenses.");
		expect(await db.expenses.listOn("2026-12-26")).toEqual([]);
		expect((await db.expenses.listOn("2026-12-25")).length).toBe(1);
	});

	it("Cancel deletes nothing; 'Everything' resets setup", async () => {
		await setUp();
		await send("lunch 2");
		await tap("clear:cancel");
		expect((await db.expenses.listOn("2026-12-26")).length).toBe(1);
		await tap("clear:reset");
		await tap("clear!:reset");
		expect(await db.settings.get()).toBeNull();
		expect(await db.expenses.listOn("2026-12-26")).toEqual([]);
	});
});

describe("monthly bill (PDF)", () => {
	it("/bill sends a PDF document; /bill last says when there's no data", async () => {
		await setUp();
		await send("lunch 2");
		await send("/bill");
		expect(sent.at(-1)!.method).toBe("sendDocument");
		await send("/bill last");
		expect(lastText()).toContain("no data for last month");
	});

	it("the last night of the month attaches the bill after the summary", async () => {
		await setUp();
		await runScheduled(Date.parse("2027-01-24T16:59:00Z"), env);
		expect(sent.slice(-2).map((c) => c.method)).toEqual(["sendMessage", "sendDocument"]);
		sent = [];
		await runScheduled(Date.parse("2027-01-10T16:59:00Z"), env);
		expect(sent.map((c) => c.method)).toEqual(["sendMessage"]);
	});
});

describe("commands", () => {
	it("/today, /month, /limit, /rate", async () => {
		await setUp();
		await send("lunch 4000r");
		await send("/today");
		expect(lastText()).toContain("🍚 lunch — 4,000៛ ($1.00)");
		await send("/month");
		expect(lastText()).toContain("(money you had left)");
		await send("/limit 12");
		expect(lastText()).toContain("Daily limit is now $12.00");
		await send("/rate 4100");
		await send("noodles 4100r");
		const rows = await db.expenses.listOn("2026-12-26");
		expect(rows.at(-1)).toMatchObject({ rielPerDollar: 4100, usdCents: 100 });
		expect(rows[0]).toMatchObject({ rielPerDollar: 4000 });
	});
});

describe("scheduled messages", () => {
	const at = (iso: string) => Date.parse(iso);

	it("9 PM: reminds only when nothing is logged, and 'Spent nothing' works", async () => {
		await setUp();
		sent = [];
		await runScheduled(at("2026-12-26T14:00:00Z"), env);
		expect(sent.at(-1)!.body.text).toContain("Nothing logged today");
		await tap("nospend:2026-12-26");
		expect(await db.noSpend.hasLoggedOn("2026-12-26")).toBe(true);

		sent = [];
		await runScheduled(at("2026-12-26T14:00:00Z"), env);
		expect(sent).toEqual([]);
	});

	it("11:59 PM: day summary; month result on the day before payday", async () => {
		await setUp();
		await send("lunch 4", OWNER, Date.UTC(2027, 0, 24, 5) / 1000);
		await runScheduled(at("2027-01-24T16:59:00Z"), env);
		const text = lastText();
		expect(text).toContain("🌙 Day summary, Sun, Jan 24");
		expect(text).toContain("📊 Month result");
		expect(text).toContain("🏦 Total saved since you started: $296.00");
	});

	it("8 AM on payday: new month from last month's values, then the questions", async () => {
		await setUp();
		await runScheduled(at("2027-01-25T01:00:00Z"), env);
		expect(await db.months.get("2027-01-25")).toMatchObject({ budgetCents: 50000, savingsGoalCents: 10000, isFirst: false });
		expect(sent.at(-1)!.body.text).toContain("💰 Payday!");

		await send("600", OWNER, Date.UTC(2027, 0, 25, 2) / 1000);
		await tap("conv:same");
		expect(lastText()).toContain("salary $600.00, saving $100.00 → $500.00 to spend");
		expect(await db.months.get("2027-01-25")).toMatchObject({ budgetCents: 60000, savingsGoalCents: 10000 });
	});

	it("stays quiet on other days and before setup", async () => {
		await runScheduled(at("2026-12-26T16:59:00Z"), env);
		await setUp();
		sent = [];
		await runScheduled(at("2027-01-10T01:00:00Z"), env);
		expect(sent).toEqual([]);
	});
});

describe("many users", () => {
	const DARA = 2;
	const dara = new Database(env.DB, DARA);

	it("gives each person their own setup, expenses, totals and Undo", async () => {
		await setUp(OWNER);
		await send("lunch 8000r", OWNER);
		await setUp(DARA);
		await send("coffee 1.5", DARA);

		expect((await db.expenses.listOn("2026-12-26")).map((e) => e.description)).toEqual(["lunch"]);
		expect((await dara.expenses.listOn("2026-12-26")).map((e) => e.description)).toEqual(["coffee"]);

		await send("/today", DARA);
		expect(lastText()).toContain("coffee");
		expect(lastText()).not.toContain("lunch");

		const ownerBatch = (await db.expenses.listOn("2026-12-26"))[0]!.batchId;
		await tap(`undo:${ownerBatch}`, DARA);
		expect((await db.expenses.listOn("2026-12-26")).length).toBe(1);
	});

	it("/clear → Everything only deletes the person who asked", async () => {
		await setUp(OWNER);
		await send("lunch 3", OWNER);
		await setUp(DARA);
		await send("coffee 1", DARA);
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-26T05:00:00Z"));
		await tap("clear!:reset", DARA);
		expect(await dara.settings.get()).toBeNull();
		expect(await dara.expenses.listOn("2026-12-26")).toEqual([]);
		expect(await db.settings.get()).not.toBeNull();
		expect((await db.expenses.listOn("2026-12-26")).length).toBe(1);
	});

	it("sends scheduled messages to every active user, in their own chat", async () => {
		await setUp(OWNER);
		await setUp(DARA);
		sent = [];
		await runScheduled(Date.parse("2026-12-26T14:00:00Z"), env);
		const chats = sent.filter((c) => c.method === "sendMessage").map((c) => Number(c.body.chat_id)).sort();
		expect(chats).toEqual([OWNER, DARA]);
	});
});

describe("scheduled messages in batches", () => {
	const at = (iso: string) => Date.parse(iso);

	async function setUpMany(count: number) {
		for (let id = 100; id < 100 + count; id++) {
			await new Database(env.DB, id).settings
				.saveStatement({ salaryCents: 50000, payday: 25, savingsGoalCents: 0, dailyLimitCents: 1000, rielPerDollar: 4000 }, "2026-12-01T00:00:00Z")
				.run();
		}
	}
	const reminders = () => sent.filter((c) => c.method === "sendMessage").length;

	it("sends 20 per minute until everyone has it, never twice", async () => {
		await setUpMany(25);
		await runScheduled(at("2026-12-26T14:00:00Z"), env);
		expect(reminders()).toBe(20);
		await runScheduled(at("2026-12-26T14:01:00Z"), env);
		expect(reminders()).toBe(25);
		await runScheduled(at("2026-12-26T14:02:00Z"), env);
		expect(reminders()).toBe(25);
		await runScheduled(at("2026-12-26T15:00:00Z"), env);
		expect(reminders()).toBe(25);
	});

	it("does nothing (not even a database call) outside the job windows", async () => {
		await setUpMany(3);
		await runScheduled(at("2026-12-26T10:00:00Z"), env);
		expect(sent).toEqual([]);
	});

	it("stops messaging someone who blocked the bot", async () => {
		await setUpMany(2);
		vi.mocked(globalThis.fetch).mockImplementationOnce(async () =>
			new Response(JSON.stringify({ ok: false, error_code: 403, description: "Forbidden: bot was blocked by the user" }), {
				status: 403,
				headers: { "content-type": "application/json" },
			}),
		);
		await runScheduled(at("2026-12-26T14:00:00Z"), env);
		const blocked = await env.DB.prepare("SELECT user_id FROM settings WHERE blocked_at IS NOT NULL").all<{ user_id: number }>();
		expect(blocked.results.map((r) => r.user_id)).toEqual([100]);

		sent = [];
		await runScheduled(at("2026-12-27T14:00:00Z"), env);
		expect(sent.map((c) => Number(c.body.chat_id))).toEqual([101]);

		await send("hi again", 100);
		const still = await env.DB.prepare("SELECT COUNT(*) AS n FROM settings WHERE blocked_at IS NOT NULL").first<{ n: number }>();
		expect(still?.n).toBe(0);
	});

	it("draws at most 2 PDF bills per run; the rest wait for the next minute", async () => {
		await setUpMany(3);
		await runScheduled(at("2027-01-24T16:59:00Z"), env);
		expect(sent.filter((c) => c.method === "sendDocument").length).toBe(2);
		await runScheduled(at("2027-01-24T17:00:00Z"), env);
		expect(sent.filter((c) => c.method === "sendDocument").length).toBe(3);
		expect(sent.filter((c) => c.method === "sendMessage").length).toBe(3);
	});
});

describe("public-ready", () => {
	it("asks for a language, then shows the privacy note before the first setup question, and on /privacy", async () => {
		await send("/start");
		expect(lastText()).toContain("Choose your language");
		sent = [];
		await tap("lang:en");
		const texts = sent.filter((c) => c.method === "sendMessage").map((c) => String(c.body.text));
		expect(texts[0]).toContain("🔒 Privacy");
		expect(texts[1]).toContain("1/4");
		await send("/privacy");
		expect(lastText()).toContain("/clear → Everything deletes all of it");
	});

	it("/export sends every expense as a CSV file", async () => {
		await setUp();
		await send("lunch 8000r\ncoffee 1.5");
		sent = [];
		await send("/export");
		expect(sent.map((c) => c.method)).toEqual(["sendDocument"]);
	});

	it("answers 'slow down' once when someone floods the bot, then ignores them", async () => {
		await setUp();
		for (let i = 0; i < 30; i++) await send("/today");
		const slowDowns = sent.filter((c) => String(c.body.text ?? "").includes("lot of messages")).length;
		expect(slowDowns).toBe(1);
		expect(lastText()).toContain("lot of messages");
	});
});

describe("categories and quick buttons", () => {
	it("setup ends with the category keyboard; typed expenses get a category", async () => {
		await setUp();
		const done = [...sent].reverse().find((c) => c.method === "sendMessage")!;
		expect(done.body.reply_markup.keyboard.flat().map((b: any) => b.text ?? b)).toEqual(["🍚 Food", "☕ Drinks", "⛽ Transport", "🛍 Shopping", "📱 Bills", "📦 Other"]);
		expect(done.body.reply_markup.is_persistent).toBe(true);
		await send("coffee 1.5\nGrab home 2");
		expect((await db.expenses.listOn("2026-12-26")).map((e) => e.category)).toEqual(["drinks", "transport"]);
		expect(lastText()).toContain("☕ coffee — $1.50");
	});

	it("tap a category, type an amount, then the next time tap a usual amount", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(DEC_26_NOON * 1000);
		await setUp();
		await send("🍚 Food");
		expect(lastText()).toContain("🍚 Food: how much?");
		await send("8000r");
		expect(lastText()).toContain("✅ Saved");
		expect(lastText()).toContain("🍚 Food — 8,000៛ ($2.00)");

		await send("🍚 Food");
		const question = [...sent].reverse().find((c) => c.method === "sendMessage")!;
		expect(question.body.reply_markup.inline_keyboard.flat().map((b: any) => b.text)).toEqual(["8,000៛", "Cancel"]);
		await tap("conv:8000r");
		await send("🍚 Food");
		await send("noodles 2.5");
		const rows = await db.expenses.listOn("2026-12-26");
		expect(rows.map((e) => [e.category, e.description, e.originalAmount])).toEqual([
			["food", "Food", 8000],
			["food", "Food", 8000],
			["food", "noodles", 250],
		]);
		expect(await db.conversation.get()).toBeNull();
	});

	it("a wrong amount asks again, and Cancel saves nothing", async () => {
		await setUp();
		await send("☕ Drinks");
		await send("hello");
		expect(lastText()).toContain("Please send an amount");
		await tap("conv:cancel");
		expect(lastText()).toBe("Cancelled.");
		expect(await db.expenses.listOn("2026-12-26")).toEqual([]);
	});

	it("/month shows spending by category", async () => {
		await setUp();
		await send("lunch 3\ncoffee 1");
		await send("/month");
		expect(lastText()).toContain("By category:");
		expect(lastText()).toContain("🍚 Food: $3.00 (75%)");
		expect(lastText()).toContain("☕ Drinks: $1.00 (25%)");
	});
});

describe("recurring costs", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(DEC_26_NOON * 1000);
	});

	it("adds one with buttons, logs it on its day as a big expense, only once", async () => {
		await setUp();
		await send("/recurring");
		expect(lastText()).toContain("You have none yet");
		await tap("rec:add");
		expect(lastText()).toContain("What do you pay regularly?");
		await tap("conv:cat:bills");
		expect(lastText()).toContain("How much do you pay for Bills each time?");
		await send("5");
		const when = [...sent].reverse().find((c) => c.method === "sendMessage")!;
		expect(when.body.reply_markup.inline_keyboard.flat().map((b: any) => b.text)).toEqual(["Every month, on the 26th", "Every week, on Saturday", "Cancel"]);
		await tap("conv:month");
		expect(lastText()).toContain("✅ Added: 📱 Bills — $5.00, every month on the 26th");
		expect(lastText()).toContain("The first one will be logged on Tue, Jan 26");
		expect(await db.recurring.list()).toMatchObject([{ description: "Bills", category: "bills", amount: 500, currency: "USD", every: "month", day: 26 }]);

		sent = [];
		await runScheduled(Date.parse("2027-01-26T00:00:00Z"), env);
		await runScheduled(Date.parse("2027-01-26T00:01:00Z"), env);
		const logged = await db.expenses.listOn("2027-01-26");
		expect(logged).toMatchObject([{ description: "Bills", usdCents: 500, isBig: true, category: "bills" }]);
		const messages = sent.filter((c) => c.method === "sendMessage");
		expect(messages).toHaveLength(1);
		expect(messages[0]!.body.text).toContain("🔁 Paid today, logged for you:");

		await runScheduled(Date.parse("2027-01-27T00:00:00Z"), env);
		expect(await db.expenses.listOn("2027-01-27")).toEqual([]);
	});

	it("typing a name and amount skips a question; a weekly one; 🗑 removes it", async () => {
		await setUp();
		await tap("rec:add");
		await send("internet 20000r");
		expect(lastText()).toContain("How often do you pay 20,000៛ for internet?");
		await tap("conv:week");
		const [r] = await db.recurring.list();
		expect(r).toMatchObject({ description: "internet", category: "bills", amount: 20000, currency: "KHR", every: "week", day: 6 });
		await tap(`rec:del:${r!.id}`);
		expect(await db.recurring.list()).toEqual([]);
		expect(lastText()).toContain("You have none yet");
	});

	it("is deleted with /clear → Everything", async () => {
		await setUp();
		await tap("rec:add");
		await send("internet 5");
		await tap("conv:month");
		await tap("clear!:reset");
		expect(await db.recurring.list()).toEqual([]);
	});
});

describe("Khmer language", () => {
	it("asks in Khmer after choosing ភាសាខ្មែរ, and the Khmer buttons log expenses", async () => {
		await send("/start");
		await tap("lang:km");
		expect(lastText()).toContain("1/4 តើប្រាក់ខែរបស់អ្នកប៉ុន្មាន");
		await send("500");
		await send("២៥");
		await tap("conv:skip");
		await send("4");
		const done = sent.filter((c) => c.method === "sendMessage").at(-1)!;
		expect(String(done.body.text)).toContain("✅ រៀបចំរួចរាល់!");
		expect(done.body.reply_markup.keyboard.flat().map((b: any) => b.text ?? b)).toContain("🍚 អាហារ");

		await send("🍚 អាហារ");
		expect(lastText()).toContain("អាហារ៖ ប៉ុន្មាន?");
		await send("8000r");
		expect(lastText()).toContain("✅ បានរក្សាទុក");
		const rows = await db.expenses.listOn("2026-12-26");
		expect(rows.map((r) => [r.description, r.category, r.originalAmount])).toEqual([["អាហារ", "food", 8000]]);

		await send("/language");
		await tap("lang:en");
		await send("/today");
		expect(lastText()).toContain("📅 Today");
	});

	it("errors are in Khmer too", async () => {
		await setUp();
		await tap("lang:km");
		await send("cofee");
		expect(lastText()).toContain("រកមិនឃើញចំនួនទឹកប្រាក់");
	});
});

describe("/start for someone already set up", () => {
	it("is short, keeps the buttons, and leaves the full list to /help", async () => {
		await setUp();
		await send("/start");
		const reply = sent.filter((c) => c.method === "sendMessage").at(-1)!;
		expect(String(reply.body.text)).toContain("Tap a category below");
		expect(String(reply.body.text)).not.toContain("/salary");
		expect(reply.body.reply_markup.keyboard).toBeDefined();
		await send("/help");
		expect(lastText()).toContain("/salary 600");
	});

	it("asks for a language first if they never chose one", async () => {
		await setUp();
		await db.preferences.setLanguage("en", "x");
		await env.DB.prepare("DELETE FROM preferences").run();
		await send("/start");
		expect(lastText()).toContain("Choose your language");
		await tap("lang:km");
		expect(lastText()).toContain("ចុចប្រភេទខាងក្រោម");
	});
});

describe("forgot the r", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(DEC_26_NOON * 1000);
	});
	it("asks riel or dollars for 'lunch 8000', and saves riel when tapped", async () => {
		await setUp();
		sent = [];
		await send("lunch 8000");
		const q = sent.filter((c) => c.method === "sendMessage").at(-1)!;
		expect(String(q.body.text)).toContain("Riel or dollars?");
		expect(q.body.reply_markup.inline_keyboard.flat().map((b: any) => b.text)).toEqual(["8,000៛ (riel)", "$8,000.00 (dollars)", "Cancel"]);
		expect(await db.expenses.listOn("2026-12-26")).toEqual([]);
		await tap("conv:riel");
		const rows = await db.expenses.listOn("2026-12-26");
		expect(rows.map((r) => [r.description, r.originalAmount, r.currency, r.usdCents])).toEqual([["lunch", 8000, "KHR", 200]]);
	});

	it("dollars keeps $8,000; small numbers and 8000r are saved straight away", async () => {
		await setUp();
		await send("laptop 8000");
		await tap("conv:usd");
		await send("coffee 1.5");
		await send("noodles 8000r");
		const rows = await db.expenses.listOn("2026-12-26");
		expect(rows.map((r) => [r.description, r.usdCents])).toEqual([["laptop", 800000], ["coffee", 150], ["noodles", 200]]);
	});

	it("after a category tap, typing 8000 asks too and keeps the category", async () => {
		await setUp();
		await send("🍚 Food");
		await send("8000");
		expect(lastText()).toContain("Riel or dollars?");
		await tap("conv:riel");
		const rows = await db.expenses.listOn("2026-12-26");
		expect(rows.map((r) => [r.description, r.category, r.originalAmount, r.currency])).toEqual([["Food", "food", 8000, "KHR"]]);
	});
});
