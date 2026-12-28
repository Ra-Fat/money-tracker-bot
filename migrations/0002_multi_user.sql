-- Migration 0002: many users. Every table gets a user_id (the person's Telegram
-- user id), and every key includes it, so one person's rows can never mix with
-- another's. Rows that existed before this migration get user_id 0; the
-- owner's id is filled in afterwards with a one-off UPDATE (so no personal id
-- is ever written into this file).
--
-- SQLite can't change a table's primary key in place, so each table is
-- rebuilt: create the new table, copy the rows, drop the old, rename.

CREATE TABLE settings_new (
	user_id            INTEGER PRIMARY KEY,
	salary_cents       INTEGER NOT NULL CHECK (salary_cents > 0),
	payday             INTEGER NOT NULL CHECK (payday BETWEEN 1 AND 31),
	savings_goal_cents INTEGER NOT NULL DEFAULT 0 CHECK (savings_goal_cents >= 0),
	daily_limit_cents  INTEGER NOT NULL CHECK (daily_limit_cents > 0),
	riel_per_dollar    INTEGER NOT NULL DEFAULT 4000 CHECK (riel_per_dollar > 0),
	created_at         TEXT NOT NULL,
	blocked_at         TEXT -- set when Telegram says the person blocked the bot
);
INSERT INTO settings_new (user_id, salary_cents, payday, savings_goal_cents, daily_limit_cents, riel_per_dollar, created_at)
	SELECT 0, salary_cents, payday, savings_goal_cents, daily_limit_cents, riel_per_dollar, created_at FROM settings;
DROP TABLE settings;
ALTER TABLE settings_new RENAME TO settings;

CREATE TABLE months_new (
	user_id            INTEGER NOT NULL,
	period_start       TEXT NOT NULL,
	period_end         TEXT NOT NULL,
	budget_cents       INTEGER NOT NULL CHECK (budget_cents >= 0),
	savings_goal_cents INTEGER NOT NULL CHECK (savings_goal_cents >= 0),
	is_first           INTEGER NOT NULL DEFAULT 0,
	PRIMARY KEY (user_id, period_start)
);
INSERT INTO months_new SELECT 0, period_start, period_end, budget_cents, savings_goal_cents, is_first FROM months;
DROP TABLE months;
ALTER TABLE months_new RENAME TO months;

CREATE TABLE expenses_new (
	id              INTEGER PRIMARY KEY AUTOINCREMENT,
	user_id         INTEGER NOT NULL,
	local_date      TEXT NOT NULL,
	created_at      TEXT NOT NULL,
	description     TEXT NOT NULL,
	original_amount INTEGER NOT NULL CHECK (original_amount > 0),
	currency        TEXT NOT NULL CHECK (currency IN ('USD', 'KHR')),
	riel_per_dollar INTEGER NOT NULL,
	usd_cents       INTEGER NOT NULL CHECK (usd_cents >= 0),
	is_big          INTEGER NOT NULL DEFAULT 0 CHECK (is_big IN (0, 1)),
	batch_id        TEXT NOT NULL
);
INSERT INTO expenses_new (id, user_id, local_date, created_at, description, original_amount, currency, riel_per_dollar, usd_cents, is_big, batch_id)
	SELECT id, 0, local_date, created_at, description, original_amount, currency, riel_per_dollar, usd_cents, is_big, batch_id FROM expenses;
DROP TABLE expenses;
ALTER TABLE expenses_new RENAME TO expenses;
CREATE INDEX expenses_by_user_date ON expenses (user_id, local_date);
CREATE INDEX expenses_by_user_batch ON expenses (user_id, batch_id);

CREATE TABLE no_spend_days_new (
	user_id    INTEGER NOT NULL,
	local_date TEXT NOT NULL,
	created_at TEXT NOT NULL,
	PRIMARY KEY (user_id, local_date)
);
INSERT INTO no_spend_days_new SELECT 0, local_date, created_at FROM no_spend_days;
DROP TABLE no_spend_days;
ALTER TABLE no_spend_days_new RENAME TO no_spend_days;

CREATE TABLE conversation_new (
	user_id    INTEGER PRIMARY KEY,
	step       TEXT NOT NULL,
	data       TEXT NOT NULL DEFAULT '{}',
	updated_at TEXT NOT NULL
);
INSERT INTO conversation_new SELECT 0, step, data, updated_at FROM conversation;
DROP TABLE conversation;
ALTER TABLE conversation_new RENAME TO conversation;
