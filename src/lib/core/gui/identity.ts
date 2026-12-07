export function scopedId(...parts: string[]): string {
	return parts.map((part) => part.replaceAll('%', '%25').replaceAll(':', '%3A')).join(':');
}

export function uniqueId(preferred: string, used: ReadonlySet<string>): string {
	let id = preferred;
	for (let suffix = 1; used.has(id); suffix++) id = `${preferred}:${suffix}`;
	return id;
}
