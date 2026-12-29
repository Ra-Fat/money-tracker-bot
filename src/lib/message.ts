export type Arg = string | number;

export interface Failure {
	ok: false;
	error: string;
	template?: string;
	args?: Arg[];
}

export function fill(template: string, args: readonly Arg[]): string {
	return template.replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)] ?? ""));
}

export function fail(template: string, ...args: Arg[]): { ok: false; error: string; template: string; args: Arg[] } {
	return { ok: false, error: fill(template, args), template, args };
}
