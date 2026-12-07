/** Module: Binds parameter targets to a headless GUI with detached reads and edit dispatch. */
import type { InputSchema } from '../params';
import { createControl } from './binding';
import type { Folder, Target } from './types';
import { createLayout } from './layout';
import * as targets from './source';
import type { Source } from './source';
import type { Gui, GuiContainer, GuiFolder, GuiSelection, GuiTarget } from './types';

export type {
	/** Live GUI with detached reads and dispatch scoped to this instance. */
	Gui,
	/** A named operation, or an operation whose key supplies its label. */
	GuiAction,
	/** Chainable label, visibility and interaction settings for an action. */
	GuiActionController,
	/** Detached action metadata. Use its dispatch ID to trigger the operation. */
	GuiActionData,
	/** Filters the current schema options by value. For a wide schema, non-choice fields throw TypeError. */
	GuiChoiceController,
	/** Supplies ordered child targets and notifies subscribers when membership changes. */
	GuiContainer,
	/** A child target and whether its folder starts collapsed. */
	GuiContainerChild,
	/** Detached field metadata with its canonical value in schema units. */
	GuiControlData,
	/** Chainable field settings with callbacks for GUI edits in schema units. */
	GuiController,
	/** Binds individual fields and actions to a top-level folder. */
	GuiFolder,
	/** A top-level folder with visible entries and its initial open state. */
	GuiFolderData,
	/** Keys to bind, or keys to omit. Values of a selection object are ignored. Use target.set(). */
	GuiSelection,
	/** Detached plain data for rendering. Empty folders are omitted. */
	GuiSnapshot,
	/** Owns schema, canonical values and actions. Notify subscribers synchronously after a change. */
	GuiTarget
} from './types';

/** Creates a local target backed by normalized values in schema units. */
export { createObjectTarget } from './source';

/** Creates an empty GUI with an optional title. Selection objects ignore their values. Use target.set() to write values. */
export function createGui(options?: { title?: string }): Gui;
/** Creates a live GUI bound to a target, with all fields selected by default.
 * Selection objects ignore their values. Use target.set() to write values.
 */
export function createGui<S extends InputSchema>(
	target: GuiTarget<S>,
	selection?: GuiSelection<NoInfer<S>>
): Gui;
/** Creates a live GUI with one folder per child. Explicit children start open. */
export function createGui(container: GuiContainer): Gui;
/** Creates a live GUI. Selection objects ignore their values. Use target.set() to write values. */
export function createGui(
	origin: Target | GuiContainer | { title?: string } = {},
	selection?: object
): Gui {
	const container = targets.readContainer(origin);
	const title = 'label' in origin ? origin.label : origin.title;
	const listeners = new Set<() => void>();
	let serial = 0;
	let closed = false;
	let stopContainer: (() => void) | undefined;
	const nextId = () => String(++serial);
	const layout = createLayout(nextId, changed);
	const { sources, connect, connectChildren, deleteSource, input } = targets.createSources({
		sync,
		changed,
		closed: () => closed
	});

	function changed(): void;
	function changed<T>(result: T): T;
	function changed<T>(result?: T) {
		for (const listener of [...listeners]) {
			if (!closed && listeners.has(listener)) listener();
		}
		return result;
	}

	function requireOpen() {
		if (closed) throw new Error('GUI has been deleted');
	}

	function sync(source: Source, schema = source.target.schema()) {
		targets.syncControls(source, schema, layout.reserve, nextId, changed);
		layout.sync(source);
	}

	function claim(folder: Folder | undefined, target: Target, key: string) {
		requireOpen();
		const { source, schema } = connect(target);
		const control = source.controls.get(key) ?? createControl(target.id, key, changed);
		folder ??= layout.reserve(target.label);
		if (control.claim?.folder !== folder) control.claim = { folder, order: ++serial };
		source.controls.set(key, control);
		sync(source, schema);
		return changed(control.controller);
	}

	function syncChildren() {
		const children = container?.children() ?? [];
		const nextIds = new Set(children.map(({ gui }) => gui.id));
		const removed = new Map<string, InputSchema | undefined>();
		// Read retained schemas before connecting replacement targets or changing the layout.
		for (const [id, source] of sources) {
			if (source.layer && !nextIds.has(id))
				removed.set(id, source.retained ? source.target.schema() : undefined);
		}
		const bindings = connectChildren(children.map(({ gui }) => gui));
		const layers = layout.setLayers(children);
		for (const [id, source] of sources) {
			if (!removed.has(id)) continue;
			layout.deleteLayer(source);
			deleteSource(id, source, removed.get(id));
		}
		for (const { source, schema } of bindings) {
			source.layer = layers.get(source.target.id);
			sync(source, schema);
		}
	}

	function action(folder: Folder | undefined, target: Target | string, key: string | (() => void)) {
		requireOpen();
		if (typeof target === 'string' && typeof key === 'function') {
			return changed(layout.add(folder ?? layout.reserve('Actions'), target, key));
		}
		if (typeof target !== 'string' && typeof key === 'string') {
			const { source, schema } = connect(target);
			sync(source, schema);
			return changed(layout.add(folder ?? layout.reserve(target.label), key, source));
		}
		throw new TypeError('Expected a target and action key or a label and function');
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
		// The string overload claims a typed key, and the selection overload returns this GUI.
		add: ((target: Target, selection?: object | string) => {
			if (typeof selection === 'string') return claim(undefined, target, selection);
			requireOpen();
			const { source, schema } = connect(target);
			source.selections.push(targets.selectKeys(selection));
			sync(source, schema);
			return changed(gui);
		}) as Gui['add'],
		// Key-specific callback types follow the schema the controller was bound to.
		controller: ((target: Target, key: string) => {
			const control = sources.get(target.id)?.controls.get(key);
			if (control) control.fetched = true;
			return control?.controller;
		}) as Gui['controller'],
		read() {
			const folders = layout.read(sources.values());
			return title === undefined ? { folders } : { title, folders };
		},
		input,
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
			for (const source of sources.values()) source.stop?.();
			sources.clear();
			layout.clear();
		}
	};
	try {
		if (container) {
			stopContainer = targets.subscribeTo(container, () => {
				if (closed) return;
				syncChildren();
				changed();
			});
			syncChildren();
		} else if ('schema' in origin) gui.add(origin, selection);
	} catch (error) {
		gui.delete();
		throw error;
	}
	return gui;
}
