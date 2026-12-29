# Money Tracker Bot

A Telegram bot that tracks daily spending in US dollars and Cambodian riel.
Anyone can press **Start** and use it: every person gets their own private data.
It runs on Cloudflare Workers with a D1 database and stays within the free plan.

- Log expenses by message: `lunch 8000r`, `coffee 1.5`, or several lines at once
- `big shoes 25` counts toward the month but not the daily limit
- Each reply shows today's total, what's left, 🟢 / 🟡 / 🔴, and an Undo button
- Category buttons (🍚 Food, ☕ Drinks, ⛽ Transport…): tap one, then tap a recent amount or type one
- Regular costs (internet, phone…) logged automatically on the day you pay them (`/recurring`)
- Khmer and English: chosen at `/start`, changed any time with `/language`
- 9 PM reminder, 11:59 PM day summary, and a PDF bill at the end of each month
- Commands: `/today` `/month` `/bill` `/recurring` `/export` `/suggest` `/salary` `/save` `/limit` `/rate` `/clear` `/language` `/help` `/cancel` `/setup` `/privacy`

All money is stored as whole cents. Dates use Phnom Penh time (UTC+7). A money month runs from payday to the day before the next payday.

## Tech stack

TypeScript · [grammY](https://grammy.dev) · Cloudflare Workers · Cloudflare D1 · Cron Triggers · Wrangler · Vitest

## Project structure

```
src/
├── index.ts                 Worker entry point: fetch → http/, scheduled → jobs/
├── http/                    Webhook gate #1: GET page, POST only, Telegram secret check
├── bot/
│   ├── create-bot.ts        Builds the bot and registers controllers in order
│   ├── middleware/          Private chats only · rate limit · the sender's own services
│   ├── controllers/         One file per feature: expenses, settings, reports, history, ...
│   ├── conversation.ts      The setup / payday / suggest questions (pure state machine)
│   ├── ask.ts               Sends a question and remembers that we're waiting for it
│   ├── context.ts           BotContext (grammY context + this person's services)
│   └── keyboards.ts         Category buttons, language buttons, Undo, /clear menu, ...
├── services/                Use cases: ledger, expenses, settings, history, bill
│   └── index.ts             Builds every service for ONE user
├── db/
│   ├── database.ts          One user's database session: a repository per table + transactions
│   └── repositories/        All SQL lives here; every query is limited to one user_id
│                            (user-directory is the only cross-user one, for the jobs)
├── domain/                  Pure business rules: money, dates, parsing, categories, recurring, suggestion, report
├── i18n/                    tr(lang, "English text") → Khmer from km.ts, or English; Khmer dates
├── models/                  Shared data types (Settings, Month, Expense, ...)
├── views/                   Message text, the PDF bill layout, the CSV export
├── jobs/                    Every-minute scheduler + reminder, nightly, payday, recurring jobs
├── lib/                     Small generic helpers (PDF writer, money formatting, rate limiter)
└── config/constants.ts      Job times, batch sizes, default exchange rate, limits
migrations/                  D1 schema
test/
├── unit/                    Pure code, runs in Node
└── integration/             Repositories, services and the whole bot against a local D1
```

### How a message flows

```
Telegram → http/webhook.ts (secret check)
        → bot/middleware (private chat · rate limit · services for ctx.from.id)
        → bot/controllers/*.controller.ts → services/*.service.ts
        → db/repositories/*.repository.ts → D1
        ← views/messages.ts builds the reply text
```

### Many users

Every table has a `user_id` (the person's Telegram user id), and every key includes it.
`bot/middleware/services.middleware.ts` builds a `Database` session for the sender, and
each repository adds `WHERE user_id = ?` to every query, so a controller can't read
someone else's rows by mistake.

### Scheduled messages

One cron trigger runs every minute. `jobs/schedule.ts` decides which message is due
(9 PM reminder, 11:59 PM summary, 8 AM payday questions, each for 60 minutes).
`jobs/scheduler.ts` sends it to the next 20 people who don't have it yet and records
that in `job_runs`. Small batches keep each run inside the free plan (50 Telegram calls
and 10 ms of CPU per run), up to about 1,200 people per message.

### Layer rules

| Layer | May use | Must not |
|---|---|---|
| `controllers` | services, views, keyboards | write SQL or compute totals |
| `services` | repositories (through `Database`), domain | know about Telegram |
| `repositories` | D1 only | contain business rules |
| `domain`, `models`, `lib` | each other only | do any I/O |

To add a feature: put the rule in `domain/` (with a unit test), the use case in `services/`, any SQL in a repository, and the Telegram handling in a new controller registered in `bot/create-bot.ts`.

## Getting started

Requirements: Node.js 22+, a Cloudflare account, and a bot token from [@BotFather](https://t.me/BotFather).

```bash
npm install
cp .dev.vars.example .dev.vars        # then fill in the two values
npx wrangler login
npx wrangler d1 create money-tracker   # put the printed database_id in wrangler.jsonc
npx wrangler d1 migrations apply money-tracker --remote
npx wrangler secret bulk .dev.vars
npm run deploy
```

Then point Telegram at your Worker (replace the placeholders):

```bash
curl "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  --data-urlencode "url=https://money-tracker-bot.<your-subdomain>.workers.dev/" \
  --data-urlencode "secret_token=<WEBHOOK_SECRET>" \
  -d 'allowed_updates=["message","callback_query"]'
```

Send `/start` to your bot and answer the 4 setup questions. Anyone else who finds the bot can do the same and gets their own data.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Run the Worker locally |
| `npm test` | Run all unit and integration tests |
| `npm run type-check` | Regenerate Cloudflare types and type-check |
| `npm run deploy` | Deploy to Cloudflare |
