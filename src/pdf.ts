// A tiny PDF writer: text, rectangles and lines on A4 pages. No library, so
// it costs almost no CPU (the free plan allows ~10 ms per run).
//
// How a PDF works (PDF 1.4, uncompressed):
//   %PDF-1.4                       header
//   1 0 obj << ... >> endobj       numbered objects: catalog, page list,
//   2 0 obj << ... >> endobj       fonts, pages and their drawing commands
//   xref                           byte offset of every object, so a reader can
//   0000000009 00000 n             jump straight to any of them
//   trailer << /Root 1 0 R >>      where to start
//   startxref 1234  %%EOF          where the xref table is
//
// Drawing commands live in each page's "content stream", e.g.
//   BT /F1 12 Tf 40 800 Td (Hello) Tj ET     -> text "Hello" at (40, 800)
//   0.1 0.3 0.5 rg 40 700 100 20 re f        -> a filled blue rectangle
// PDF measures from the BOTTOM-left corner; this class lets callers measure
// from the TOP (y grows downward, like a screen) and flips it.
//
// Fonts: the built-in Helvetica and Helvetica-Bold, which every PDF reader has,
// so nothing is embedded. They only cover Western characters (WinAnsi):
// Khmer text becomes "?" and the riel sign is written as "riel".

export type RGB = readonly [number, number, number]; // each 0..1

export const A4 = { width: 595.28, height: 841.89 };

// Character widths (per 1000 units of font size) for ASCII 32..126, from the
// standard Adobe font metrics. Needed to right-align numbers and cut long text.
const HELVETICA = [
	278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
	556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
	667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556,
	556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const HELVETICA_BOLD = [
	278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
	556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
	667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611,
	611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];
// A few WinAnsi characters above ASCII: [byte, width].
const EXTRA: Record<string, [number, number]> = { "•": [0x95, 350], "–": [0x96, 556], "—": [0x97, 1000], "’": [0x92, 222] };

// Width of every byte 0..255, one table per font, built once. Looking a
// number up in an array is much faster than branching per character.
function widthTable(ascii: number[]): Uint16Array {
	const table = new Uint16Array(256).fill(556);
	ascii.forEach((w, i) => (table[32 + i] = w));
	for (const [byte, w] of Object.values(EXTRA)) table[byte] = w;
	return table;
}
const WIDTHS = { regular: widthTable(HELVETICA), bold: widthTable(HELVETICA_BOLD) };

const PLAIN_ASCII = /^[\x20-\x7e]*$/;

// Turns any text into WinAnsi bytes (one char per byte).
export function toWinAnsi(text: string): string {
	if (PLAIN_ASCII.test(text)) return text; // the common case: nothing to convert
	let out = "";
	for (const ch of text.replace(/៛/g, " riel").replace(/…/g, "...")) {
		const code = ch.codePointAt(0)!;
		if (code >= 32 && code <= 126) out += ch;
		else if (EXTRA[ch]) out += String.fromCharCode(EXTRA[ch][0]);
		else if (code >= 160 && code <= 255) out += ch;
		else out += "?";
	}
	return out;
}

function winAnsiWidth(winAnsi: string, size: number, bold: boolean): number {
	const table = bold ? WIDTHS.bold : WIDTHS.regular;
	let units = 0;
	for (let i = 0; i < winAnsi.length; i++) units += table[winAnsi.charCodeAt(i) & 0xff]!;
	return (units * size) / 1000;
}

// Width of text in points.
export function textWidth(text: string, size: number, bold = false): number {
	return winAnsiWidth(toWinAnsi(text), size, bold);
}

// Shortens text with "..." until it fits in maxWidth.
export function fitText(text: string, maxWidth: number, size: number, bold = false): string {
	if (textWidth(text, size, bold) <= maxWidth) return text;
	let t = text;
	while (t.length > 0 && textWidth(`${t}...`, size, bold) > maxWidth) t = t.slice(0, -1);
	return `${t}...`;
}

// Numbers in PDF commands: at most 2 decimals, no trailing zeros.
function n(v: number): string {
	return String(Math.round(v * 100) / 100);
}

function color(c: RGB): string {
	return c.map(n).join(" ");
}

// Inside (...) strings, \ ( and ) must be escaped; other bytes go as octal.
const NEEDS_ESCAPE = /[\\()\x7f-\xff]/;
function pdfString(winAnsi: string): string {
	if (!NEEDS_ESCAPE.test(winAnsi)) return `(${winAnsi})`;
	let out = "";
	for (const ch of winAnsi) {
		const code = ch.charCodeAt(0);
		if (ch === "\\" || ch === "(" || ch === ")") out += `\\${ch}`;
		else if (code > 126) out += `\\${code.toString(8).padStart(3, "0")}`;
		else out += ch;
	}
	return `(${out})`;
}

export interface TextOptions {
	size?: number;
	bold?: boolean;
	color?: RGB;
	align?: "left" | "right" | "center";
}

export class Pdf {
	private pages: string[][] = [];

	get pageCount(): number {
		return this.pages.length;
	}

	addPage(): void {
		this.pages.push([]);
	}

	private get ops(): string[] {
		if (this.pages.length === 0) this.addPage();
		return this.pages[this.pages.length - 1]!;
	}

	// y is measured from the top of the page (to the text's baseline).
	text(x: number, y: number, text: string, o: TextOptions = {}): void {
		const size = o.size ?? 10;
		const bytes = toWinAnsi(text);
		let left = x;
		if (o.align === "right" || o.align === "center") {
			const width = winAnsiWidth(bytes, size, !!o.bold); // only measured when needed
			left = o.align === "right" ? x - width : x - width / 2;
		}
		this.ops.push(
			`BT ${color(o.color ?? [0.06, 0.07, 0.1])} rg /${o.bold ? "F2" : "F1"} ${n(size)} Tf ${n(left)} ${n(A4.height - y)} Td ${pdfString(bytes)} Tj ET`,
		);
	}

	// A rectangle whose TOP-left corner is (x, y).
	rect(x: number, y: number, w: number, h: number, o: { fill?: RGB; stroke?: RGB; lineWidth?: number }): void {
		const parts: string[] = ["q"];
		if (o.fill) parts.push(`${color(o.fill)} rg`);
		if (o.stroke) parts.push(`${color(o.stroke)} RG ${n(o.lineWidth ?? 1)} w`);
		parts.push(`${n(x)} ${n(A4.height - y - h)} ${n(w)} ${n(h)} re`, o.fill && o.stroke ? "B" : o.fill ? "f" : "S", "Q");
		this.ops.push(parts.join(" "));
	}

	line(x1: number, y1: number, x2: number, y2: number, o: { color?: RGB; width?: number; dash?: number[] } = {}): void {
		this.ops.push(
			`q ${color(o.color ?? [0.8, 0.8, 0.8])} RG ${n(o.width ?? 1)} w [${(o.dash ?? []).map(n).join(" ")}] 0 d ${n(x1)} ${n(A4.height - y1)} m ${n(x2)} ${n(A4.height - y2)} l S Q`,
		);
	}

	// Assembles the objects, the xref table and the trailer into file bytes.
	toBytes(title = "Report"): Uint8Array {
		if (this.pages.length === 0) this.addPage();
		const objects: string[] = [];
		const pageCount = this.pages.length;
		// Object numbers: 1 catalog, 2 page list, 3-4 fonts, 5 info, then
		// for each page i: page = 6 + 2i, its content stream = 7 + 2i.
		const kids = this.pages.map((_, i) => `${6 + 2 * i} 0 R`).join(" ");
		objects.push("<< /Type /Catalog /Pages 2 0 R >>");
		objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pageCount} >>`);
		objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
		objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
		objects.push(`<< /Title ${pdfString(toWinAnsi(title))} /Producer (money-tracker-bot) >>`);
		for (const [i, ops] of this.pages.entries()) {
			const stream = ops.join("\n");
			objects.push(
				`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.width} ${A4.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + 2 * i} 0 R >>`,
			);
			objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
		}

		let file = "%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n"; // 2nd line: binary marker
		const offsets: number[] = [];
		for (const [i, body] of objects.entries()) {
			offsets.push(file.length); // every char is one byte, so length = offset
			file += `${i + 1} 0 obj\n${body}\nendobj\n`;
		}
		const xrefAt = file.length;
		file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
		for (const off of offsets) file += `${String(off).padStart(10, "0")} 00000 n \n`;
		file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;

		const bytes = new Uint8Array(file.length);
		for (let i = 0; i < file.length; i++) bytes[i] = file.charCodeAt(i) & 0xff;
		return bytes;
	}
}
