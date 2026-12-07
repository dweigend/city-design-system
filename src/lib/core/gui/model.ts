import { createActions } from './action';
import { createControl } from './control';
import { createFolders } from './layout';
import {
	createSource,
	dispatchControl,
	selectKeys,
	subscribeSource,
	subscribeTo,
	suspendSource,
	syncControls,
	type Source,
	type Target
} from './source';
import type { Gui, GuiContainer, GuiFolder } from './types';

export function createGuiModel(
	origin: Target | GuiContainer | { title?: string },
	selection?: object
): Gui {
	const container =
		!('schema' in origin) && 'children' in origin && typeof origin.children === 'function'
			? origin
			: undefined;
	const title = 'label' in origin ? origin.label : origin.title;
	const sources = new Map<string, Source>();
	const folders = createFolders();
	const folderHandles = new Map<string, GuiFolder>();
	const listeners = new Set<() => void>();
	let serial = 0;
	let closed = false;
	let stopContainer: (() => void) | undefined;
	const nextId = () => String(++serial);
	const changed = () => {
		for (const listener of [...listeners]) {
			if (closed || !listeners.has(listener)) continue;
			listener();
		}
	};
	const actions = createActions(nextId, changed);

	function requireOpen() {
		if (closed) throw new Error('GUI has been deleted');
	}

	function sync(source: Source) {
		syncControls(source, folders.add, nextId, changed);
		actions.sync(source);
	}

	function sourceFor(target: Target): Source {
		const source = sources.get(target.id) ?? createSource(target);
		if (source.target === target && source.stop) return source;
		subscribeSource(source, target, () => {
			if (closed) return;
			sync(source);
			if (!source.writing) changed();
		});
		sources.set(target.id, source);
		return source;
	}

	function addAction(
		folderId: string | undefined,
		target: Target | string,
		key: string | (() => void)
	) {
		requireOpen();
		if (typeof target === 'string' && typeof key === 'function') {
			const { controller } = actions.addInline(folderId ?? folders.add('Actions'), target, key);
			changed();
			return controller;
		}
		if (typeof target !== 'string' && typeof key === 'string') {
			const source = sourceFor(target);
			source.retained = true;
			sync(source);
			const { controller } = actions.addTarget(folderId ?? folders.add(target.label), source, key);
			changed();
			return controller;
		}
		throw new TypeError('Expected a target and action key or a label and function');
	}

	function claim(folderId: string | undefined, target: Target, key: string) {
		requireOpen();
		const source = sourceFor(target);
		source.retained = true;
		const control = source.controls.get(key) ?? createControl(target.id, key, changed);
		const id = folderId ?? folders.add(target.label);
		if (control.claim?.folderId !== id) control.claim = { folderId: id, order: ++serial };
		source.controls.set(key, control);
		sync(source);
		changed();
		return control.controller;
	}

	function syncChildren() {
		const children = container?.children() ?? [];
		const layers = folders.setLayers(children);
		for (const [id, source] of sources) {
			if (source.layer === undefined || layers.has(id)) continue;
			actions.deleteLayer(source);
			source.layer = undefined;
			const fetched = [...source.controls.values()].some((control) => control.fetched);
			if (fetched) suspendSource(source);
			else if (source.retained) sync(source);
			else {
				sources.delete(id);
				suspendSource(source);
			}
		}
		for (const { gui: target } of children) {
			const source = sourceFor(target);
			source.layer = layers.get(target.id)?.id;
			sync(source);
		}
	}

	function add(target: Target, pick?: object | string) {
		requireOpen();
		if (typeof pick === 'string') return claim(undefined, target, pick);
		const source = sourceFor(target);
		source.retained = true;
		source.selections.push(selectKeys(pick));
		sync(source);
		changed();
		return gui;
	}

	function controller(target: Target, key: string) {
		const control = sources.get(target.id)?.controls.get(key);
		if (!control) return undefined;
		control.fetched = true;
		return control.controller;
	}

	const gui: Gui = {
		addFolder(label, options) {
			requireOpen();
			const id = folders.add(label, options?.open);
			const existing = folderHandles.get(id);
			if (existing) return existing;
			const handle: GuiFolder = {
				// The field's schema kind determines the values carried by this controller.
				add: ((target: Target, key: string) => claim(id, target, key)) as GuiFolder['add'],
				addAction: (target: Target | string, key: string | (() => void)) =>
					addAction(id, target, key)
			};
			folderHandles.set(id, handle);
			return handle;
		},
		// The string overload claims a typed key, and the selection overload returns this GUI.
		add: add as Gui['add'],
		addAction: (target: Target | string, key: string | (() => void)) =>
			addAction(undefined, target, key),
		// Key-specific callback types follow the schema the controller was bound to.
		controller: controller as Gui['controller'],
		read() {
			const data = folders.read(sources, actions.entries);
			return title === undefined ? { folders: data } : { title, folders: data };
		},
		input(dispatchId, value, final) {
			dispatchControl(sources, dispatchId, value, final, sync, changed, () => closed);
		},
		subscribe(fn) {
			if (!closed) listeners.add(fn);
			return () => {
				listeners.delete(fn);
			};
		},
		trigger: actions.trigger,
		delete() {
			if (closed) return;
			closed = true;
			listeners.clear();
			stopContainer?.();
			for (const source of sources.values()) source.stop?.();
			sources.clear();
			folders.clear();
			folderHandles.clear();
			actions.entries.clear();
		}
	};
	try {
		if (container) {
			stopContainer = subscribeTo(container, () => {
				if (closed) return;
				syncChildren();
				changed();
			});
			syncChildren();
		} else if ('schema' in origin) add(origin, selection);
	} catch (error) {
		gui.delete();
		throw error;
	}
	return gui;
}
