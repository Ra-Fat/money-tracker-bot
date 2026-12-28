// A small "fixed window" rate limiter: at most `limit` actions per key in each
// window. It lives in the Worker's memory, so it protects one server instance
// (Cloudflare runs many); that is enough to stop one person flooding the bot
// and using up the free plan, at zero cost (no database write per message).

export type RateDecision = "allow" | "warn" | "block"; // warn = first refusal in this window

export class RateLimiter {
	private readonly windows = new Map<number, { start: number; count: number }>();

	constructor(
		private readonly limit: number,
		private readonly windowMs: number,
		private readonly maxKeys = 10_000, // memory cap
	) {}

	reset(): void {
		this.windows.clear();
	}

	check(key: number, now: number): RateDecision {
		let w = this.windows.get(key);
		if (!w || now - w.start >= this.windowMs) {
			if (this.windows.size >= this.maxKeys) this.windows.clear();
			w = { start: now, count: 0 };
			this.windows.set(key, w);
		}
		w.count++;
		if (w.count <= this.limit) return "allow";
		return w.count === this.limit + 1 ? "warn" : "block";
	}
}
