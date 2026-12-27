// The question the bot is waiting for an answer to (one row, or none).
// `step` names the question; `data` holds the answers given so far.
export interface Conversation {
	step: string;
	data: Record<string, unknown>;
}
