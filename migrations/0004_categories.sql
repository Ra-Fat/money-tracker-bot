ALTER TABLE expenses ADD COLUMN category TEXT NOT NULL DEFAULT 'other'
	CHECK (category IN ('food', 'drinks', 'transport', 'shopping', 'bills', 'other'));

UPDATE expenses SET category = 'drinks'
WHERE lower(description) LIKE '%coffee%' OR lower(description) LIKE '%cafe%' OR lower(description) LIKE '%tea%'
   OR lower(description) LIKE '%juice%' OR lower(description) LIKE '%drink%' OR lower(description) LIKE '%water%';

UPDATE expenses SET category = 'food'
WHERE category = 'other' AND (lower(description) LIKE '%lunch%' OR lower(description) LIKE '%dinner%'
   OR lower(description) LIKE '%breakfast%' OR lower(description) LIKE '%food%' OR lower(description) LIKE '%rice%'
   OR lower(description) LIKE '%noodle%' OR lower(description) LIKE '%snack%');

UPDATE expenses SET category = 'transport'
WHERE category = 'other' AND (lower(description) LIKE '%fuel%' OR lower(description) LIKE '%petrol%'
   OR lower(description) LIKE '%grab%' OR lower(description) LIKE '%taxi%' OR lower(description) LIKE '%tuk%'
   OR lower(description) LIKE '%parking%');

UPDATE expenses SET category = 'bills'
WHERE category = 'other' AND (lower(description) LIKE '%internet%' OR lower(description) LIKE '%wifi%'
   OR lower(description) LIKE '%phone%' OR lower(description) LIKE '%electric%');

UPDATE expenses SET category = 'shopping'
WHERE category = 'other' AND (lower(description) LIKE '%shoe%' OR lower(description) LIKE '%shirt%'
   OR lower(description) LIKE '%clothes%' OR lower(description) LIKE '%bag%');
