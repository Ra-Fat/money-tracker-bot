CREATE TABLE preferences (
	user_id INTEGER PRIMARY KEY,
	language TEXT NOT NULL CHECK (language IN ('en', 'km')),
	updated_at TEXT NOT NULL
);
