// Compares two strings in "constant time": it always takes the same time,
// whether the first character is wrong or the last one. A normal `===` stops
// at the first difference, and an attacker could measure that tiny time
// difference to guess the secret one character at a time.
export function safeEqual(a: string, b: string): boolean {
	const encoder = new TextEncoder();
	const x = encoder.encode(a);
	const y = encoder.encode(b);
	if (x.byteLength !== y.byteLength) return false;
	return crypto.subtle.timingSafeEqual(x, y);
}
