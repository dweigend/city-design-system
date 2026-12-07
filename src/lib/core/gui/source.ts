import { defineInput, resolveInput, type InputSchema, type InputValues } from '../params';
import { bindControl, createControl, deactivate, readEdit, type Control } from './binding';
import type { Folder, GuiAction, GuiContainer, GuiTarget, Target } from './types';

export type Source = {
	target: Target;
	controls: Map<string, Control>;
	selections: ((key: string) => boolean)[];
	layer?: Folder;
	stop?: () => void;
	retained?: boolean;
	writing?: boolean;
};

export function readContainer(origin: Target | GuiContainer | { title?: string }) {
	if ('schema' in origin || !('children' in origin)) return;
	if (typeof origin.children === 'function') return origin;
}

export function subscribeTo(target: Pick<Target, 'subscribe'>, notify: () => void) {
	let subscribed = false;
	const unsubscribe = target.subscribe(() => {
		if (subscribed) notify();
	});
	subscribed = true;
	return () => {
		subscribed = false;
		unsubscribe();
	};
}

export function selectKeys(selection?: object): (key: string) => boolean {
	if (!selection) return () => true;
	const omit: unknown = Object.getOwnPropertyDescriptor(selection, 'omit')?.value;
	if (Array.isArray(omit)) {
		const omitted = new Set<unknown>(omit);
		return (key) => !omitted.has(key);
	}
	const keys = new Set(Object.keys(selection));
	return (key) => keys.has(key);
}

export function syncControls(
	source: Source,
	reserve: (label: string) => Folder,
	nextId: () => string,
	changed: () => void
) {
	const { controls } = source;
	const schema = source.target.schema();
	const selected = (key: string) => source.selections.some((includes) => includes(key));
	const create = (key: string) => createControl(source.target.id, key, changed);
	for (const key of Object.keys(schema)) {
		if (!controls.has(key) && (source.layer || selected(key))) controls.set(key, create(key));
	}
	for (const [key, control] of controls) refresh(key, control);

	function refresh(key: string, control: Control) {
		const field = Object.hasOwn(schema, key) ? schema[key] : undefined;
		const folder = control.claim?.folder ?? source.layer ?? selectedFolder(key, field);
		if (!field || !folder) deactivate(control);
		else {
			controls.set(
				key,
				bindControl(control, { field, folder }, nextId, () => create(key))
			);
		}
	}
	function selectedFolder(key: string, field: InputSchema[string] | undefined) {
		if (field && selected(key)) return reserve(field.group ?? source.target.label);
	}
}

export function dispatchInput(
	sources: Iterable<Source>,
	dispatchId: string,
	value: unknown,
	final: boolean,
	update: { sync(source: Source): void; changed(): void; closed(): boolean }
) {
	if (!dispatchId) return;
	for (const source of sources) {
		for (const control of source.controls.values()) {
			if (control.entry.dispatchId === dispatchId)
				return writeControl(source, control, value, final, update);
		}
	}
}

function writeControl(
	source: Source,
	control: Control,
	value: unknown,
	final: boolean,
	update: { sync(source: Source): void; changed(): void; closed(): boolean }
) {
	if (source.writing) return;
	const { key } = control;
	const values = source.target.read();
	const next = readEdit(control, values, value);
	if (next === undefined) return;
	const current = values[key];
	const actual = Object.is(next, current) ? current : applyEdit({ [key]: next });
	if (final && actual !== undefined && !update.closed()) control.finish?.(actual);

	function applyEdit(patch: Partial<InputValues<InputSchema>>) {
		source.writing = true;
		try {
			source.target.set(patch, { final });
		} finally {
			source.writing = false;
			if (!update.closed()) update.sync(source);
		}
		if (update.closed()) return;
		// A synchronous schema change can make the original controller dormant during the write.
		const actual = control.bound ? source.target.read()[key] : undefined;
		update.changed();
		if (!update.closed() && actual !== undefined) control.change?.(actual);
		return actual;
	}
}

export function sourceFor(
	sources: Map<string, Source>,
	target: Target,
	notify: (source: Source) => void
): Source {
	const source: Source = sources.get(target.id) ?? { target, controls: new Map(), selections: [] };
	if (source.target === target && source.stop) return source;
	const stop = subscribeTo(target, () => notify(source));
	const previousStop = source.stop;
	source.target = target;
	source.stop = stop;
	previousStop?.();
	sources.set(target.id, source);
	return source;
}

export function removeSource(
	sources: Map<string, Source>,
	id: string,
	source: Source,
	sync: (source: Source) => void
) {
	source.layer = undefined;
	const fetched = [...source.controls.values()].some((control) => control.fetched);
	if (!fetched && source.retained) return sync(source);
	if (!fetched) sources.delete(id);
	for (const control of source.controls.values()) deactivate(control);
	source.stop?.();
	source.stop = undefined;
}

let objectCount = 0;

/** Creates a local target backed by normalized values in schema units.
 * Validates and detaches the schema. Reads are detached. Changed writes notify synchronously. Invalid inputs follow resolveInput.
 * Omitted IDs are unique in creation order and the default label is Parameters.
 */
export function createObjectTarget<const S extends InputSchema, A extends string = never>(
	schema: S,
	initial?: Partial<InputValues<NoInfer<S>>>,
	options?: { id?: string; label?: string; actions?: Readonly<Record<A, GuiAction>> }
): GuiTarget<S, A> {
	// Validation and detachment preserve the keys and literal field values of the input schema.
	const definition = defineInput(schema) as S;
	let values = resolveInput(definition, initial);
	const listeners = new Set<() => void>();
	return {
		id: options?.id ?? `object-${++objectCount}`,
		label: options?.label ?? 'Parameters',
		schema: () => definition,
		read: () => ({ ...values }),
		set(patch) {
			const next = resolveInput(definition, { ...values, ...patch });
			if (Object.keys(next).every((key) => Object.is(next[key], values[key]))) return;
			values = next;
			for (const listener of [...listeners]) listener();
		},
		subscribe(fn) {
			listeners.add(fn);
			return () => void listeners.delete(fn);
		},
		// With no actions supplied, the inferred action key type defaults to never.
		actions: options?.actions ?? ({} as Readonly<Record<A, GuiAction>>)
	};
}
