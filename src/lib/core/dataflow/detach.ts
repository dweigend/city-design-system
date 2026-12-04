import { allocateClone, isReference, populateClone } from './value-graph';

type CloneOptions = {
	reuse?: (source: object) => object | undefined;
	copied?: (source: object, copy: object) => void;
};

// Callers validate the data graph before cloning. A view's buffer is allocated before the view.
export function clonePlainData<T>(value: T, { reuse, copied }: CloneOptions = {}): T {
	const copies = new WeakMap<object, object>();
	const pending: [object, object][] = [];
	function remember(source: object, target: object) {
		copies.set(source, target);
		copied?.(source, target);
		pending.push([source, target]);
		return target;
	}
	function buffer(source: ArrayBuffer): ArrayBuffer {
		const existing = copies.get(source) ?? reuse?.(source);
		return (existing ?? remember(source, new Uint8Array(source).slice().buffer)) as ArrayBuffer;
	}
	function allocate(source: object): object {
		if (source instanceof ArrayBuffer) return buffer(source);
		const existing = copies.get(source) ?? reuse?.(source);
		return existing ?? remember(source, allocateClone(source, buffer));
	}

	const clone = (entry: unknown): unknown => (isReference(entry) ? allocate(entry) : entry);
	const result = clone(value) as T;
	while (pending.length) {
		const [source, target] = pending.pop() as [object, object];
		populateClone(source, target, clone);
	}
	return result;
}
