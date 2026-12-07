/** Module: Binds parameter targets to a headless GUI with detached reads and edit dispatch. */
import type { InputSchema } from '../params';
import { Control, type Target } from './controls';
import { createLayout, Source } from './layout';
import type { Gui, GuiContainer, GuiFolder, GuiSelection, GuiTarget } from './types';
export type {
	/** Live model with detached reads and scoped edit dispatch. */ Gui,
	/** Observable owner of schema, canonical values and actions. */ GuiTarget,
	/** Selects keys or omits keys. Values are ignored. */ GuiSelection,
	/** Ordered, observable collection of child targets. */ GuiContainer,
	/** Target and its initial layer state. */ GuiContainerChild,
	/** Operation with an optional label. */ GuiAction,
	/** Fluent settings for actions. */ GuiActionController,
	/** Detached action metadata. */ GuiActionData,
	/** Detached field data in schema units. */ GuiControlData,
	/** Fluent settings and edit callbacks for fields. */ GuiController,
	/** Field settings with a choice subset. */ GuiChoiceController,
	/** Binds fields and actions to one folder. */ GuiFolder,
	/** Detached visible folder metadata and entries. */ GuiFolderData,
	/** Detached read of the visible GUI. */ GuiSnapshot
} from './types';
/** Creates a local target with a detached schema and canonical values. */
export { createObjectTarget } from './controls';
type View = GuiContainer | { title?: string };
type Select<S extends InputSchema> = GuiSelection<NoInfer<S>>;
/** Creates an empty GUI or binds ordered child layers or selected target fields. */
export function createGui(origin?: View): Gui;
export function createGui<S extends InputSchema>(target: GuiTarget<S>, select?: Select<S>): Gui;
export function createGui(origin: Target | View = {}, selection?: object): Gui {
	const sources = new Map<string, Source>();
	const listeners = new Set<() => void>();
	const changed = () => {
		for (const listener of [...listeners]) if (listeners.has(listener)) listener();
	};
	let serial = 0;
	let closed = false;
	let stopContainer: (() => void) | undefined;
	const next = () => String(++serial);
	let layout = createLayout(next, changed);
	const title = 'label' in origin ? origin.label : origin.title;
	function sync(source: Source, schema = source.target.schema()) {
		const { target, controls, layer, selections } = source;
		for (const key of new Set([...controls.keys(), ...Object.keys(schema)])) {
			const field = Object.hasOwn(schema, key) ? schema[key] : undefined;
			const current = controls.get(key);
			let folder = current?.claim?.folder ?? layer;
			if (folder === undefined && field && selections.some((includes) => includes(key)))
				folder = layout.reserve(field.group ?? target.label).id;
			if (!field || folder === undefined) current?.deactivate();
			else {
				const control = current ?? new Control(target.id, key, changed);
				controls.set(key, control.sync(field, folder, next));
			}
		}
		layout.sync(source);
	}
	function prepare(target: Target, retain = false) {
		if (closed) throw new Error('GUI has been deleted');
		const schema = target.schema();
		const source = sources.get(target.id) ?? new Source(target);
		const binding = { target, source, schema, stop: undefined as (() => void) | undefined };
		if (source.target !== target || !source.stop)
			binding.stop = target.subscribe(() => {
				if (closed || !binding.stop || source.stop !== binding.stop) return;
				sync(source);
				if (!source.writing) changed();
			});
		if (retain) {
			activate(binding);
			source.retained = true;
		}
		return binding;
	}
	function activate({ target, source, stop }: ReturnType<typeof prepare>) {
		if (!stop) return;
		const previous = source.stop;
		Object.assign(source, { target, stop });
		sources.set(target.id, source);
		previous?.();
	}
	function setChildren(children: ReturnType<GuiContainer['children']>) {
		const targets = new Map(children.map(({ gui }) => [gui.id, gui]));
		const removed = new Map<Source, InputSchema | undefined>();
		for (const source of sources.values())
			if (source.layer !== undefined && !targets.has(source.target.id))
				removed.set(source, source.retained ? source.target.schema() : undefined);
		const bindings: ReturnType<typeof prepare>[] = [];
		try {
			for (const target of targets.values()) bindings.push(prepare(target));
		} catch (error) {
			for (const { stop } of bindings) stop?.();
			throw error;
		}
		bindings.forEach(activate);
		const layers = layout.setLayers(children, targets);
		for (const [source, schema] of removed) {
			layout.sync(source, true);
			source.layer = undefined;
			if (schema) sync(source, schema);
			else if (!source.detach()) sources.delete(source.target.id);
		}
		for (const { source, schema } of bindings) {
			source.layer = layers.get(source.target.id)?.id;
			sync(source, schema);
		}
	}
	function add(folder: string | undefined, target: Target, selection?: object | string) {
		const { source, schema } = prepare(target, true);
		let control: Control | undefined;
		if (typeof selection === 'string') {
			control = source.controls.get(selection) ?? new Control(target.id, selection, changed);
			folder ??= layout.reserve(target.label).id;
			if (control.claim?.folder !== folder) control.claim = { folder, order: ++serial };
			source.controls.set(selection, control);
		} else source.select(selection);
		sync(source, schema);
		changed();
		return control?.controller ?? gui;
	}
	function action(folder: string | undefined, target: Target | string, key: string | (() => void)) {
		if (closed) throw new Error('GUI has been deleted');
		if (typeof target === 'string' && typeof key === 'function')
			return layout.add(folder ?? layout.reserve('Actions').id, target, key, true);
		if (typeof target === 'string' || typeof key !== 'string')
			throw new TypeError('Expected a target and action key or a label and function');
		const { source, schema } = prepare(target, true);
		sync(source, schema);
		return layout.add(folder ?? layout.reserve(target.label).id, key, source, true);
	}
	function edit(source: Source, key: string, control: Control, value: unknown, final: boolean) {
		if (source.writing) return;
		const dispatchId = control.dispatchId;
		const active = () => !closed && control.dispatchId === dispatchId;
		const values = source.target.read();
		const nextValue = control.edit(key, values, value);
		if (nextValue === undefined) return;
		const previous = values[key];
		let stored = previous;
		if (!Object.is(nextValue, previous)) {
			source.writing = true;
			try {
				source.target.set({ [key]: nextValue }, { final });
			} finally {
				source.writing = false;
				if (!closed) sync(source);
			}
			if (active()) stored = source.target.read()[key];
			changed();
			if (stored !== undefined && active() && !Object.is(stored, previous))
				control.change?.(stored);
		}
		if (final && stored !== undefined && active()) control.finish?.(stored);
	}
	const heading = title === undefined ? {} : { title };
	const gui: Gui = {
		addFolder(label, options) {
			if (closed) throw new Error('GUI has been deleted');
			const folder = layout.reserve(label, options?.open);
			const claim = add.bind(undefined, folder.id) as GuiFolder['add'];
			return (folder.handle ??= { add: claim, addAction: action.bind(undefined, folder.id) });
		},
		addAction: action.bind(undefined, undefined),
		add: add.bind(undefined, undefined) as Gui['add'],
		controller: ((target: Target, key: string) => {
			const control = sources.get(target.id)?.controls.get(key);
			if (control) control.fetched = true;
			return control?.controller;
		}) as Gui['controller'],
		read: () => ({ ...heading, folders: layout.read(sources.values()) }),
		input(dispatchId, value, final) {
			if (!dispatchId) return;
			for (const source of sources.values())
				for (const [key, control] of source.controls)
					if (control.dispatchId === dispatchId) return edit(source, key, control, value, final);
		},
		trigger: (id) => layout.trigger(id),
		subscribe(listener) {
			if (!closed) listeners.add(listener);
			return () => void listeners.delete(listener);
		},
		delete() {
			if (closed) return;
			closed = true;
			listeners.clear();
			const stops = Array.from(sources.values(), ({ stop }) => stop);
			for (const stop of [stopContainer, ...stops]) stop?.();
			sources.clear();
			layout = createLayout(next, changed);
		}
	};
	try {
		if ('schema' in origin) gui.add(origin, selection);
		else if ('children' in origin && typeof origin.children === 'function') {
			stopContainer = origin.subscribe(() => {
				if (closed || !stopContainer) return;
				setChildren(origin.children());
				changed();
			});
			setChildren(origin.children());
		}
	} catch (error) {
		gui.delete();
		throw error;
	}
	return gui;
}
