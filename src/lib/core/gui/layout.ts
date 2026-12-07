import { appearance, bind, readControl, readLabel, scopedId, type Binding } from './binding';
import type { Source } from './source';
import type {
	Folder,
	GuiAction,
	GuiActionController,
	GuiActionData,
	GuiContainerChild,
	GuiControlData,
	GuiFolder,
	GuiFolderData
} from './types';

function uniqueId(preferred: string, used: { has(id: string): boolean }) {
	let id = preferred;
	for (let suffix = 1; used.has(id); suffix++) id = `${preferred}:${suffix}`;
	return id;
}

type ManualFolder = Folder & { handle?: GuiFolder };

function readFolders(
	folders: Folder[],
	sources: Iterable<Source>,
	actions: Iterable<Action>
): readonly GuiFolderData[] {
	const data = new Map(folders.map((folder) => [folder.id, emptyFolder(folder)]));
	const claims: { folder: Folder; order: number; entry: GuiControlData }[] = [];
	for (const source of sources) collectControls(source);
	for (const { folder, entry } of claims.sort((left, right) => left.order - right.order)) {
		data.get(folder.id)?.controls.push(entry);
	}
	for (const action of actions) {
		const entry = actionData(action);
		if (entry) data.get(action.folder.id)?.actions.push(entry);
	}
	return [...data.values()].filter(({ controls, actions }) => controls.length || actions.length);

	function collectControls({ target, controls, stop }: Source) {
		if (!controls.size || !stop) return;
		const values = target.read();
		for (const key of Object.keys(target.schema())) {
			const control = controls.get(key);
			const entry = control && readControl(control, values);
			if (!entry) continue;
			if (control.claim) claims.push({ ...control.claim, entry });
			else if (control.bound) data.get(control.bound.folder.id)?.controls.push(entry);
		}
	}
}

function emptyFolder({ id, label, defaultOpen }: Folder) {
	const controls: GuiControlData[] = [];
	const actions: GuiActionData[] = [];
	return { id, label, defaultOpen, controls, actions };
}

type Action = {
	entry: Binding;
	folder: Folder;
	label: string;
	read: () => GuiAction | undefined;
	controller: GuiActionController;
	source?: Source;
};

function readAction(source: Source, key: string) {
	const { actions } = source.target;
	return Object.hasOwn(actions, key) ? actions[key] : undefined;
}

function actionData({ entry, label: fallback, read }: Action) {
	const { id, dispatchId } = entry;
	const operation = read();
	if (!dispatchId || entry.hidden || !operation) return;
	const fallbackLabel = typeof operation === 'function' ? fallback : operation.label;
	const label = readLabel(entry.label, fallbackLabel);
	return { id, dispatchId, label, disabled: !!entry.disabled };
}

export function createLayout(nextId: () => string, changed: () => void) {
	const entries = new Map<string, Action>();
	let inlineIndex = 0;
	const manual = new Map<string, ManualFolder>();
	let layers = new Map<string, Folder>();
	const usedFolderIds = (current = layers) =>
		new Set([...current.values(), ...manual.values()].map(({ id }) => id));

	// Remember first insertion and reserve identities for folders that are currently empty.
	function reserve(label: string, defaultOpen = true): ManualFolder {
		const existing = manual.get(label);
		if (existing) return existing;
		const folder = { id: uniqueId(label, usedFolderIds()), label, defaultOpen };
		manual.set(label, folder);
		return folder;
	}

	function add(folder: Folder, label: string, operation: Source | (() => void)) {
		const source = typeof operation === 'function' ? undefined : operation;
		if (source) {
			for (const action of entries.values()) {
				if (action.folder.id === folder.id && action.source === source && action.label === label)
					return action.controller;
			}
		}
		const preferred = source
			? scopedId(source.target.id, 'action', label)
			: scopedId(folder.id, 'action', String(inlineIndex++));
		const entry: Binding = { id: uniqueId(preferred, entries) };
		const read =
			typeof operation === 'function' ? () => operation : () => readAction(operation, label);
		const controller = appearance(entry, changed);
		bind(entry, read() ? nextId : undefined);
		entries.set(entry.id, { entry, folder, label, read, source, controller });
		return controller;
	}
	function deleteLayer(source: Source, scope: 'all' | 'missing' = 'all') {
		for (const [id, action] of entries) {
			if (action.source !== source || action.folder.id !== source.layer?.id) continue;
			if (scope === 'all' || !action.read()) entries.delete(id);
		}
	}

	return {
		reserve,
		setLayers(children: readonly GuiContainerChild[]) {
			const previous = layers;
			const ids = new Set(children.map(({ gui }) => gui.id));
			for (const id of previous.keys()) if (!ids.has(id)) previous.delete(id);
			const used = usedFolderIds(previous);
			layers = new Map(
				children.map(({ gui, implicit }) => {
					const id = previous.get(gui.id)?.id ?? uniqueId(gui.id, used);
					used.add(id);
					return [gui.id, { id, label: gui.label, defaultOpen: !implicit }];
				})
			);
			return layers;
		},
		read: (sources: Iterable<Source>) =>
			readFolders([...layers.values(), ...manual.values()], sources, entries.values()),
		add,
		deleteLayer,
		sync(source: Source) {
			const layer = source.layer;
			if (layer) {
				deleteLayer(source, 'missing');
				for (const key of Object.keys(source.target.actions)) add(layer, key, source);
			}
			for (const action of entries.values()) {
				if (action.source === source) bind(action.entry, action.read() ? nextId : undefined);
			}
		},
		clear() {
			manual.clear();
			layers.clear();
			entries.clear();
		},
		trigger(this: void, dispatchId: string) {
			if (!dispatchId) return;
			for (const { entry, read } of entries.values()) {
				if (entry.dispatchId !== dispatchId || entry.hidden || entry.disabled) continue;
				const operation = read();
				if (typeof operation === 'function') operation();
				else operation?.run();
				return;
			}
		}
	};
}
