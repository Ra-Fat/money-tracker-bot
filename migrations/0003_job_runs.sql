-- Migration 0003: remembers which scheduled message each person already got,
-- so the every-minute cron can send in small batches and never sends twice.
CREATE TABLE job_runs (
	user_id  INTEGER NOT NULL,
	job      TEXT NOT NULL,     -- 'reminder' | 'nightly' | 'payday'
	for_date TEXT NOT NULL,     -- the Phnom Penh date the message is for
	status   TEXT NOT NULL,     -- 'done' | 'blocked' | 'failed'
	done_at  TEXT NOT NULL,
	PRIMARY KEY (job, for_date, user_id)
);
