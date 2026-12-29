import type { Database } from "../db/database";
import type { Lang } from "../i18n";

export class PreferencesService {
	constructor(private readonly db: Database) {}

	language(): Promise<Lang | null> {
		return this.db.preferences.language();
	}

	setLanguage(language: Lang): Promise<void> {
		return this.db.preferences.setLanguage(language, new Date().toISOString());
	}
}
