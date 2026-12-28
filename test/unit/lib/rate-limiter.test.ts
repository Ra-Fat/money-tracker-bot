import { describe, expect, it } from "vitest";
import { RateLimiter } from "../../../src/lib/rate-limiter";

describe("RateLimiter", () => {
	it("allows up to the limit, warns once, then blocks until the window ends", () => {
		const limiter = new RateLimiter(3, 60_000);
		expect([1, 2, 3].map(() => limiter.check(7, 0))).toEqual(["allow", "allow", "allow"]);
		expect(limiter.check(7, 1000)).toBe("warn");
		expect(limiter.check(7, 2000)).toBe("block");
		expect(limiter.check(7, 60_000)).toBe("allow"); // new window
	});

	it("counts each person separately", () => {
		const limiter = new RateLimiter(1, 60_000);
		expect(limiter.check(1, 0)).toBe("allow");
		expect(limiter.check(2, 0)).toBe("allow");
		expect(limiter.check(1, 0)).toBe("warn");
	});
});
