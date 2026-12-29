CREATE TABLE recurring (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	user_id INTEGER NOT NULL,
	description TEXT NOT NULL,
	category TEXT NOT NULL CHECK (category IN ('food', 'drinks', 'transport', 'shopping', 'bills', 'other')),
	amount INTEGER NOT NULL CHECK (amount > 0),
	currency TEXT NOT NULL CHECK (currency IN ('USD', 'KHR')),
	every TEXT NOT NULL CHECK (every IN ('month', 'week')),
	day INTEGER NOT NULL CHECK ((every = 'month' AND day BETWEEN 1 AND 31) OR (every = 'week' AND day BETWEEN 0 AND 6)),
	created_at TEXT NOT NULL
);

CREATE INDEX recurring_user ON recurring (user_id);
