import { compareText } from './document';

export function isReference(value: unknown): value is object {
	return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

function descriptorValues(value: object): unknown[] {
	const keys = Reflect.ownKeys(value);
	const names = keys.filter((key) => typeof key === 'string').sort(compareText);
	const symbols = keys.filter((key) => typeof key === 'symbol');
	return [...names, ...symbols].flatMap((key) => {
		const descriptor: { value?: unknown; get?: unknown; set?: unknown } | undefined =
			Object.getOwnPropertyDescriptor(value, key);
		if (!descriptor) return [];
		if ('value' in descriptor) return [descriptor.value];
		return [descriptor.get, descriptor.set];
	});
}

export function objectChildren(value: object): unknown[] {
	if (value instanceof Map) return [...value].flatMap(([key, entry]): unknown[] => [key, entry]);
	if (value instanceof Set) return [...value];
	if (ArrayBuffer.isView(value)) return [value.buffer];
	return descriptorValues(value);
}

export function reachableObjects(roots: readonly unknown[]): object[] {
	const seen = new WeakSet<object>();
	const pending = [...roots].reverse();
	const objects: object[] = [];
	while (pending.length) {
		const value = pending.pop();
		if (!isReference(value) || seen.has(value)) continue;
		seen.add(value);
		objects.push(value);
		const next = objectChildren(value);
		for (let i = next.length - 1; i >= 0; i--) pending.push(next[i]);
	}
	return objects;
}
