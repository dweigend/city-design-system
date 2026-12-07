import { defineInput, resolveInput, type InputSchema, type InputValues } from '../params';
import { bindControl, createControl, deactivate, readEdit, type Control } from './binding';
import type { Folder, Gui, GuiAction, GuiContainer, GuiTarget, Target } from './types';

export type Source = {
	target: Target;
	controls: Map<string, Control>;
	selections: Selection[];
	layer?: Folder;
	stop?: () => void;
	retained?: boolean;
	writing?: boolean;
};
type Selection = (key: string) => boolean;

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

export function selectKeys(selection?: object): Selection {
	if (!selection) return () => true;
	const omit: unknown = Object.getOwnPropertyDescriptor(selection, 'omit')?.value;
	const excludes = Array.isArray(omit);
	const keys = new Set<unknown>(excludes ? omit : Object.keys(selection));
	return (key) => (excludes ? !keys.has(key) : keys.has(key));
}

export function syncControls(
	source: Source,
	schema: InputSchema,
	reserve: (label: string) => Folder,
	nextId: () => string,
	changed: () => void
) {
	const { controls } = source;
	const selected = (key: string) => source.selections.some((includes) => includes(key));
	const create = (key: string) => createControl(source.target.id, key, changed);
	for (const key of Object.keys(schema)) {
		if (!controls.has(key) && (source.layer || selected(key))) controls.set(key, create(key));
	}
	for (const [key, control] of controls) refresh(key, control);

	function refresh(key: string, control: Control) {
		const field = Object.hasOwn(schema, key) ? schema[key] : undefined;
		if (!field) return deactivate(control);
		let folder = control.claim?.folder ?? source.layer;
		if (!folder && selected(key)) folder = reserve(field.group ?? source.target.label);
		if (!folder) return deactivate(control);
		const binding = bindControl(control, { field, folder }, nextId, () => create(key));
		controls.set(key, binding);
	}
}

type Updates = {
	sync(this: void, source: Source, schema?: InputSchema): void;
	changed(this: void): void;
	closed(this: void): boolean;
};

export function createSources({ sync, changed, closed }: Updates) {
	const sources = new Map<string, Source>();
	function prepare(target: Target, schema: InputSchema) {
		const source = sources.get(target.id) ?? createSource(target);
		if (source.target === target && source.stop) return { source, schema };
		const stop = subscribeTo(target, () => {
			if (closed() || source.stop !== stop) return;
			sync(source);
			if (!source.writing) changed();
		});
		return {
			source,
			schema,
			stop,
			activate() {
				const previousStop = source.stop;
				source.target = target;
				source.stop = stop;
				sources.set(target.id, source);
				previousStop?.();
			}
		};
	}
	function connect(target: Target) {
		const binding = prepare(target, target.schema());
		binding.activate?.();
		binding.source.retained = true;
		return binding;
	}
	function connectChildren(children: readonly Target[]) {
		const definitions = new Map(
			children.map((target) => [target.id, { target, schema: target.schema() }])
		);
		const bindings: ReturnType<typeof prepare>[] = [];
		try {
			for (const { target, schema } of definitions.values()) bindings.push(prepare(target, schema));
		} catch (error) {
			for (const binding of bindings) binding.stop?.();
			throw error;
		}
		for (const binding of bindings) binding.activate?.();
		return bindings;
	}
	function deleteSource(id: string, source: Source, schema: InputSchema | undefined) {
		source.layer = undefined;
		if (schema) return sync(source, schema);
		for (const [key, control] of source.controls) {
			if (control.fetched) deactivate(control);
			else source.controls.delete(key);
		}
		if (source.controls.size === 0) sources.delete(id);
		source.stop?.();
		source.stop = undefined;
	}
	const input: Gui['input'] = (dispatchId, value, final) => {
		if (!dispatchId) return;
		for (const source of sources.values()) {
			for (const control of source.controls.values()) {
				if (control.entry.dispatchId === dispatchId) return write(source, control, value, final);
			}
		}
	};
	function write(source: Source, control: Control, value: unknown, final: boolean) {
		if (source.writing) return;
		const activeDispatchId = control.entry.dispatchId;
		const active = () => !closed() && control.entry.dispatchId === activeDispatchId;
		const { key } = control;
		const values = source.target.read();
		const next = readEdit(control, values, value);
		if (next === undefined) return;
		const current = values[key];
		const actual = Object.is(next, current) ? current : applyEdit(next);
		if (final && actual !== undefined && active()) control.finish?.(actual);

		function applyEdit(nextValue: typeof next) {
			source.writing = true;
			try {
				source.target.set({ [key]: nextValue }, { final });
			} finally {
				source.writing = false;
				if (!closed()) sync(source);
			}
			if (closed()) return;
			// A synchronous schema change can invalidate the edit even if the controller rebinds.
			const actual = active() ? source.target.read()[key] : undefined;
			changed();
			if (actual !== undefined && !Object.is(actual, current) && active()) control.change?.(actual);
			return actual;
		}
	}
	return { sources, connect, connectChildren, deleteSource, input };
}

function createSource(target: Target): Source {
	return { target, controls: new Map(), selections: [] };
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
			for (const listener of [...listeners]) {
				if (listeners.has(listener)) listener();
			}
		},
		subscribe(listener) {
			listeners.add(listener);
			return () => void listeners.delete(listener);
		},
		// With no actions supplied, the inferred action key type defaults to never.
		actions: options?.actions ?? ({} as Readonly<Record<A, GuiAction>>)
	};
}
