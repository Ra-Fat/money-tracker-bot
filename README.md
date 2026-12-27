# Money Tracker Bot

A private Telegram bot that tracks daily spending in US dollars and Cambodian riel.
It runs on Cloudflare Workers with a D1 database and stays within the free plan.

- Log expenses by message: `lunch 8000r`, `coffee 1.5`, or several lines at once
- `big shoes 25` counts toward the month but not the daily limit
- Each reply shows today's total, what's left, 🟢 / 🟡 / 🔴, and an Undo button
- 9 PM reminder, 11:59 PM day summary, and a PDF bill at the end of each month
- Commands: `/today` `/month` `/bill` `/suggest` `/salary` `/save` `/limit` `/rate` `/clear` `/cancel` `/setup`

All money is stored as whole cents. Dates use Phnom Penh time (UTC+7). A money month runs from payday to the day before the next payday.

## Tech stack

TypeScript · [grammY](https://grammy.dev) · Cloudflare Workers · Cloudflare D1 · Cron Triggers · Wrangler · Vitest

## Project structure

```
src/
├── index.ts                 Worker entry point: fetch → http/, scheduled → jobs/
├── http/                    Webhook gates (GET page, POST only, Telegram secret check)
├── bot/
│   ├── create-bot.ts        Builds the bot and registers controllers in order
│   ├── middleware/          Owner check (only OWNER_ID may use the bot)
│   ├── controllers/         One file per feature: expenses, settings, reports, history, ...
│   ├── conversation.ts      The setup / payday / suggest questions (pure state machine)
│   ├── ask.ts               Sends a question and remembers that we're waiting for it
│   └── keyboards.ts         Inline buttons (Undo, /clear menu, ...)
├── services/                Use cases: ledger, expenses, settings, history, bill
│   └── index.ts             Wires every service to one database session
├── db/
│   ├── database.ts          The database session: one repository per table + transactions
│   └── repositories/        All SQL lives here, nowhere else
├── domain/                  Pure business rules: money, dates, parsing, suggestion, report
├── models/                  Shared data types (Settings, Month, Expense, ...)
├── views/                   Message text and the PDF bill layout
├── jobs/                    Scheduled messages: reminder, nightly, payday
├── lib/                     Small generic helpers (PDF writer, money formatting)
└── config/constants.ts      Cron times, default exchange rate, limits
migrations/                  D1 schema
test/
├── unit/                    Pure code, runs in Node
└── integration/             Repositories, services and the whole bot against a local D1
```

### How a message flows

```
Telegram → http/webhook.ts (secret check) → bot/create-bot.ts (owner check)
        → bot/controllers/*.controller.ts → services/*.service.ts
        → db/repositories/*.repository.ts → D1
        ← views/messages.ts builds the reply text
```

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
cp .dev.vars.example .dev.vars        # then fill in the three values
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

Send `/start` to your bot and answer the 4 setup questions.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Run the Worker locally |
| `npm test` | Run all unit and integration tests |
| `npm run type-check` | Regenerate Cloudflare types and type-check |
| `npm run deploy` | Deploy to Cloudflare |
