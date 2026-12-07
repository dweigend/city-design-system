/** Module: Binds parameter targets to a headless GUI with detached reads and edit dispatch. */
import type { InputSchema } from '../params';
import { createControl } from './binding';
import { createLayout } from './layout';
import { createSources, selectKeys, subscribeTo } from './source';
import type {
	Folder,
	Gui,
	GuiContainer,
	GuiFolder,
	GuiSelection,
	GuiTarget,
	Target
} from './types';

export type {
	/** Live model with detached reads and instance-scoped dispatch. */
	Gui,
	/** Operation with an optional explicit label. */
	GuiAction,
	/** Chainable action settings. */
	GuiActionController,
	/** Detached action metadata. */
	GuiActionData,
	/** Controller that can filter choice options. */
	GuiChoiceController,
	/** Ordered, observable collection of child targets. */
	GuiContainer,
	/** Child target and initial collapsed state. */
	GuiContainerChild,
	/** Detached field metadata in schema units. */
	GuiControlData,
	/** Chainable field settings and edit callbacks. */
	GuiController,
	/** Binds fields and actions to a top-level folder. */
	GuiFolder,
	/** Detached folder data and its initial open state. */
	GuiFolderData,
	/** Selects keys or omits keys. Values are ignored. */
	GuiSelection,
	/** Detached plain data containing nonempty folders. */
	GuiSnapshot,
	/** Owns schema, canonical values and actions. */
	GuiTarget
} from './types';

/** Creates a local target backed by normalized values in schema units. */
export { createObjectTarget } from './source';

/** Creates an empty GUI with an optional title. */
export function createGui(options?: { title?: string }): Gui;
/** Binds all fields by default. Selection values are ignored. Use target.set() to write values. */
export function createGui<S extends InputSchema>(
	target: GuiTarget<S>,
	selection?: GuiSelection<NoInfer<S>>
): Gui;
/** Binds one folder per child. Explicit children start open. */
export function createGui(container: GuiContainer): Gui;
export function createGui(
	origin: Target | GuiContainer | { title?: string } = {},
	selection?: object
): Gui {
	const container =
		!('schema' in origin) && 'children' in origin && typeof origin.children === 'function'
			? origin
			: undefined;
	const title = 'label' in origin ? origin.label : origin.title;
	const listeners = new Set<() => void>();
	let serial = 0;
	let closed = false;
	let stopContainer: (() => void) | undefined;
	const nextId = () => String(++serial);
	const layout = createLayout(nextId, changed);
	const sources = createSources(layout, nextId, changed, () => closed);
	function changed() {
		for (const listener of [...listeners]) if (listeners.has(listener)) listener();
	}
	function requireOpen() {
		if (closed) throw new Error('GUI has been deleted');
	}
	function claim(folder: Folder | undefined, target: Target, key: string) {
		requireOpen();
		const { source, schema } = sources.connect(target);
		const control = source.controls.get(key) ?? createControl(target.id, key, changed);
		folder ??= layout.reserve(target.label);
		if (control.claim?.folder !== folder) control.claim = { folder, order: ++serial };
		source.controls.set(key, control);
		sources.sync(source, schema);
		changed();
		return control.controller;
	}
	function action(folder: Folder | undefined, target: Target | string, key: string | (() => void)) {
		requireOpen();
		if (typeof target === 'string' && typeof key === 'function') {
			const controller = layout.add(folder ?? layout.reserve('Actions'), target, key);
			changed();
			return controller;
		}
		if (typeof target === 'string' || typeof key !== 'string')
			throw new TypeError('Expected a target and action key or a label and function');
		const { source, schema } = sources.connect(target);
		sources.sync(source, schema);
		const controller = layout.add(folder ?? layout.reserve(target.label), key, source);
		changed();
		return controller;
	}
	const gui: Gui = {
		addFolder(label, options) {
			requireOpen();
			const folder = layout.reserve(label, options?.open);
			return (folder.handle ??= {
				add: claim.bind(undefined, folder) as GuiFolder['add'],
				addAction: action.bind(undefined, folder)
			});
		},
		addAction: action.bind(undefined, undefined),
		add: ((target: Target, selection?: object | string) => {
			if (typeof selection === 'string') return claim(undefined, target, selection);
			requireOpen();
			const { source, schema } = sources.connect(target);
			source.selections.push(selectKeys(selection));
			sources.sync(source, schema);
			changed();
			return gui;
		}) as Gui['add'],
		controller: ((target: Target, key: string) => {
			const control = sources.entries.get(target.id)?.controls.get(key);
			if (control) control.fetched = true;
			return control?.controller;
		}) as Gui['controller'],
		read: () => ({
			...(title === undefined ? {} : { title }),
			folders: layout.read(sources.entries.values())
		}),
		input: sources.input,
		subscribe(listener) {
			if (!closed) listeners.add(listener);
			return () => void listeners.delete(listener);
		},
		trigger: layout.trigger,
		delete() {
			if (closed) return;
			closed = true;
			listeners.clear();
			stopContainer?.();
			for (const source of sources.entries.values()) source.stop?.();
			sources.entries.clear();
			layout.clear();
		}
	};
	try {
		if (container) {
			stopContainer = subscribeTo(container, () => {
				if (closed) return;
				sources.setChildren(container.children());
				changed();
			});
			sources.setChildren(container.children());
		} else if ('schema' in origin) gui.add(origin, selection);
	} catch (error) {
		gui.delete();
		throw error;
	}
	return gui;
}
