export type RateDecision = "allow" | "warn" | "block";

export class RateLimiter {
	private readonly windows = new Map<number, { start: number; count: number }>();

	constructor(
		private readonly limit: number,
		private readonly windowMs: number,
		private readonly maxKeys = 10_000,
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
