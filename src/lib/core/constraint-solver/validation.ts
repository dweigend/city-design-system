export function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isList(value: unknown): value is readonly unknown[] {
	if (!Array.isArray(value)) return false;
	for (let index = 0; index < value.length; index++) if (!Object.hasOwn(value, index)) return false;
	return true;
}

export function isId(value: unknown): value is string {
	return typeof value === 'string' && value.length > 0;
}

export function compareId(a: string, b: string): number {
	if (a < b) return -1;
	return Number(a > b);
}

export function isCount(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
