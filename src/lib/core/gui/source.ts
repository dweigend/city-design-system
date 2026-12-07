import {
	defineInput,
	resolveInput,
	type InputPrimitive,
	type InputSchema,
	type InputValues
} from '../params';
import { bindControl, createControl, deactivate, readEdit, type Source } from './binding';
import type { createLayout } from './layout';
import type { GuiAction, GuiContainerChild, GuiTarget, Target } from './types';

export function subscribeTo(target: Pick<Target, 'subscribe'>, notify: () => void) {
	let ready = false;
	const stop = target.subscribe(() => {
		if (ready) notify();
	});
	ready = true;
	return () => {
		ready = false;
		stop();
	};
}

export function selectKeys(selection?: object) {
	if (!selection) return () => true;
	const omit: unknown = Object.getOwnPropertyDescriptor(selection, 'omit')?.value;
	const excludes = Array.isArray(omit);
	const keys = new Set<unknown>(excludes ? omit : Object.keys(selection));
	return (key: string) => keys.has(key) !== excludes;
}

export function createSources(
	layout: ReturnType<typeof createLayout>,
	nextId: () => string,
	changed: () => void,
	closed: () => boolean
) {
	const entries = new Map<string, Source>();
	function sync(source: Source, schema = source.target.schema()) {
		const { controls, target, layer, selections } = source;
		const selected = (key: string) => selections.some((includes) => includes(key));
		const keys = new Set([...controls.keys(), ...Object.keys(schema)]);
		for (const key of keys) {
			const control = controls.get(key);
			const field = Object.hasOwn(schema, key) ? schema[key] : undefined;
			const create = () => createControl(target.id, key, changed);
			let folder = control?.claim?.folder ?? layer;
			if (!folder && field && selected(key)) folder = layout.reserve(field.group ?? target.label);
			if (field && folder)
				controls.set(key, bindControl(control ?? create(), field, folder, nextId, create));
			else if (control) deactivate(control);
		}
		layout.sync(source);
	}
	function prepare(target: Target, schema: InputSchema) {
		const source: Source = entries.get(target.id) ?? {
			target,
			controls: new Map(),
			selections: []
		};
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
				const previous = source.stop;
				Object.assign(source, { target, stop });
				entries.set(target.id, source);
				previous?.();
			}
		};
	}
	function connect(target: Target) {
		const binding = prepare(target, target.schema());
		binding.activate?.();
		binding.source.retained = true;
		return binding;
	}
	function setChildren(children: readonly GuiContainerChild[]) {
		const ids = new Set(children.map(({ gui }) => gui.id));
		const removed = new Map<Source, InputSchema | undefined>();
		for (const source of entries.values()) {
			if (source.layer && !ids.has(source.target.id))
				removed.set(source, source.retained ? source.target.schema() : undefined);
		}
		const schemas = new Map(
			children.map(({ gui }) => [gui.id, { target: gui, schema: gui.schema() }])
		);
		// Prepare subscriptions before replacing any active layer.
		const bindings: ReturnType<typeof prepare>[] = [];
		try {
			for (const { target, schema } of schemas.values()) bindings.push(prepare(target, schema));
		} catch (error) {
			for (const binding of bindings) binding.stop?.();
			throw error;
		}
		for (const binding of bindings) binding.activate?.();
		const layers = layout.setLayers(children);
		for (const [source, schema] of removed) {
			layout.deleteLayer(source);
			source.layer = undefined;
			if (schema) sync(source, schema);
			else {
				for (const [key, control] of source.controls) {
					if (control.fetched) deactivate(control);
					else source.controls.delete(key);
				}
				if (!source.controls.size) entries.delete(source.target.id);
				source.stop?.();
				source.stop = undefined;
			}
		}
		for (const { source, schema } of bindings) {
			source.layer = layers.get(source.target.id);
			sync(source, schema);
		}
	}
	function input(dispatchId: string, value: unknown, final: boolean) {
		if (!dispatchId) return;
		for (const source of entries.values())
			for (const control of source.controls.values()) {
				if (control.dispatchId !== dispatchId) continue;
				if (source.writing) return;
				const { key } = control;
				const values = source.target.read();
				const next = readEdit(control, values, value);
				if (next === undefined) return;
				const current = values[key];
				const active = () => !closed() && control.dispatchId === dispatchId;
				let actual: InputPrimitive | undefined = current;
				if (!Object.is(next, current)) {
					source.writing = true;
					try {
						source.target.set({ [key]: next }, { final });
					} finally {
						source.writing = false;
						if (!closed()) sync(source);
					}
					actual = active() ? source.target.read()[key] : undefined;
					if (!closed()) changed();
					if (actual !== undefined && !Object.is(actual, current) && active())
						control.change?.(actual);
				}
				if (final && actual !== undefined && active()) control.finish?.(actual);
				return;
			}
	}
	return { entries, connect, setChildren, sync, input };
}

let objectCount = 0;

/** Validates and detaches the schema, normalizes values and notifies synchronously on changes. */
export function createObjectTarget<const S extends InputSchema, A extends string = never>(
	schema: S,
	initial?: Partial<InputValues<NoInfer<S>>>,
	options?: { id?: string; label?: string; actions?: Readonly<Record<A, GuiAction>> }
): GuiTarget<S, A> {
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
			for (const listener of [...listeners]) if (listeners.has(listener)) listener();
		},
		subscribe(listener) {
			listeners.add(listener);
			return () => void listeners.delete(listener);
		},
		actions: options?.actions ?? ({} as Readonly<Record<A, GuiAction>>)
	};
}
