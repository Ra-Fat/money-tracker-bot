// Remembers which question the bot is waiting for (see bot/conversation.ts
// for the questions themselves).

import type { Database } from "../db/database";
import type { Conversation } from "../models";

export class ConversationService {
	constructor(private readonly db: Database) {}

	current(): Promise<Conversation | null> {
		return this.db.conversation.get();
	}

	waitFor(step: string, data: Record<string, unknown>): Promise<void> {
		return this.db.conversation.set({ step, data }, new Date().toISOString());
	}

	clear(): Promise<void> {
		return this.db.conversation.clear();
	}
}
