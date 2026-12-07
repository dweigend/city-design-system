import { bindControl, createControl, deactivateControl, readEdit, type Control } from './control';
import type { GuiTarget } from './types';
import type { InputPrimitive, InputSchema } from '../params';

export type Target = GuiTarget<InputSchema, string>;

export function createSource(target: Target) {
	return {
		target,
		controls: new Map<string, Control>(),
		layerActions: new Map<string, string>(),
		selections: [] as ((key: string) => boolean)[],
		layer: undefined as string | undefined,
		stop: undefined as (() => void) | undefined,
		retained: false,
		writing: false
	};
}

export type Source = ReturnType<typeof createSource>;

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

export function subscribeSource(source: Source, target: Target, notify: () => void) {
	const stop = subscribeTo(target, notify);
	const previousStop = source.stop;
	source.target = target;
	source.stop = stop;
	previousStop?.();
}

export function suspendSource(source: Source) {
	for (const control of source.controls.values()) deactivateControl(control);
	source.stop?.();
	source.stop = undefined;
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
	group: (label: string) => string,
	nextId: () => string,
	changed: () => void
) {
	const schema = source.target.schema();
	const selected = (key: string) => source.selections.some((includes) => includes(key));
	for (const key of Object.keys(schema)) {
		if (!source.controls.has(key) && (source.layer !== undefined || selected(key))) {
			source.controls.set(key, createControl(source.target.id, key, changed));
		}
	}
	for (const [key, control] of source.controls) {
		const field = Object.hasOwn(schema, key) ? schema[key] : undefined;
		const folder = control.claim?.folderId ?? source.layer ?? groupOf(field, selected(key));
		const bound = bindControl(control, field, folder, nextId, () =>
			createControl(source.target.id, key, changed)
		);
		source.controls.set(key, bound);
	}

	function groupOf(field: InputSchema[string] | undefined, selected: boolean) {
		if (field && selected) return group(field.group ?? source.target.label);
	}
}

export function dispatchControl(
	sources: ReadonlyMap<string, Source>,
	dispatchId: string,
	value: unknown,
	final: boolean,
	sync: (source: Source) => void,
	changed: () => void,
	isClosed: () => boolean
) {
	if (!dispatchId) return;
	for (const source of sources.values()) {
		for (const control of source.controls.values()) {
			if (control.dispatchId === dispatchId) {
				return writeControl(source, control, value, final, sync, changed, isClosed);
			}
		}
	}
}

function writeControl(
	source: Source,
	control: Control,
	value: unknown,
	final: boolean,
	sync: (source: Source) => void,
	changed: () => void,
	isClosed: () => boolean
) {
	if (source.writing) return;
	const values = source.target.read();
	const next = readEdit(control, values, value);
	if (next === undefined) return;
	const current = values[control.key];
	const actual = Object.is(next, current) ? current : applyEdit(next);
	if (final && actual !== undefined && !isClosed()) control.finish?.(actual);

	function applyEdit(next: InputPrimitive) {
		const key = control.key;
		source.writing = true;
		try {
			source.target.set({ [key]: next }, { final });
		} finally {
			source.writing = false;
			if (!isClosed()) sync(source);
		}
		if (isClosed()) return;
		// A synchronous schema change can make the original controller dormant during the write.
		const actual = control.field ? source.target.read()[key] : undefined;
		changed();
		if (!isClosed() && actual !== undefined) control.change?.(actual);
		return actual;
	}
}
