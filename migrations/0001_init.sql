-- Migration 0001: the first version of the database.
-- Money is always stored as whole numbers (US cents, or riel for originals).
-- Dates are "YYYY-MM-DD" text in Phnom Penh time.

-- Your settings: exactly one row (id is always 1), written by the setup questions.
CREATE TABLE settings (
	id                 INTEGER PRIMARY KEY CHECK (id = 1),
	salary_cents       INTEGER NOT NULL CHECK (salary_cents > 0),
	payday             INTEGER NOT NULL CHECK (payday BETWEEN 1 AND 31),
	savings_goal_cents INTEGER NOT NULL DEFAULT 0 CHECK (savings_goal_cents >= 0),
	daily_limit_cents  INTEGER NOT NULL CHECK (daily_limit_cents > 0),
	riel_per_dollar    INTEGER NOT NULL DEFAULT 4000 CHECK (riel_per_dollar > 0),
	created_at         TEXT NOT NULL
);

-- One row per money month (payday to the day before the next payday).
-- budget = the salary, or for the very first month the money you had left.
CREATE TABLE months (
	period_start       TEXT PRIMARY KEY,
	period_end         TEXT NOT NULL,
	budget_cents       INTEGER NOT NULL CHECK (budget_cents >= 0),
	savings_goal_cents INTEGER NOT NULL CHECK (savings_goal_cents >= 0),
	is_first           INTEGER NOT NULL DEFAULT 0
);

-- Every expense. We keep what you typed (original amount, currency, the rate
-- used) AND the converted US cents, so changing /rate never rewrites history.
CREATE TABLE expenses (
	id              INTEGER PRIMARY KEY AUTOINCREMENT,
	local_date      TEXT NOT NULL,
	created_at      TEXT NOT NULL,
	description     TEXT NOT NULL,
	original_amount INTEGER NOT NULL CHECK (original_amount > 0),
	currency        TEXT NOT NULL CHECK (currency IN ('USD', 'KHR')),
	riel_per_dollar INTEGER NOT NULL,
	usd_cents       INTEGER NOT NULL CHECK (usd_cents >= 0),
	is_big          INTEGER NOT NULL DEFAULT 0 CHECK (is_big IN (0, 1)),
	batch_id        TEXT NOT NULL -- one message = one batch = one Undo
);
CREATE INDEX expenses_by_date ON expenses (local_date);
CREATE INDEX expenses_by_batch ON expenses (batch_id);

-- Days you tapped "Spent nothing" (counts as logged for the reminder/streak).
CREATE TABLE no_spend_days (
	local_date TEXT PRIMARY KEY,
	created_at TEXT NOT NULL
);

-- Which answer the bot is waiting for (setup questions, payday questions).
-- One row at most; `data` holds the answers so far as JSON.
CREATE TABLE conversation (
	id         INTEGER PRIMARY KEY CHECK (id = 1),
	step       TEXT NOT NULL,
	data       TEXT NOT NULL DEFAULT '{}',
	updated_at TEXT NOT NULL
);
