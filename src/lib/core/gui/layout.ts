import {
	appearance,
	bind,
	readControl,
	readLabel,
	scopedId,
	type Binding,
	type Source
} from './binding';
import type {
	Folder,
	GuiAction,
	GuiContainerChild,
	GuiControlData,
	GuiFolder,
	GuiActionData
} from './types';

function uniqueId(preferred: string, used: { has(id: string): boolean }) {
	let id = preferred;
	for (let suffix = 1; used.has(id); suffix++) id = `${preferred}:${suffix}`;
	return id;
}
type ManualFolder = Folder & { handle?: GuiFolder };
type Action = {
	entry: Binding;
	folder: Folder;
	label: string;
	operation: Source | (() => void);
	controller: ReturnType<typeof appearance>;
};
function readAction({ operation, label }: Action): GuiAction | undefined {
	if (typeof operation === 'function') return operation;
	const { actions } = operation.target;
	return Object.hasOwn(actions, label) ? actions[label] : undefined;
}
export function createLayout(nextId: () => string, changed: () => void) {
	const entries = new Map<string, Action>();
	const manual = new Map<string, ManualFolder>();
	let layers = new Map<string, Folder>();
	let inlineIndex = 0;
	const usedFolderIds = () => new Set([...layers.values(), ...manual.values()].map(({ id }) => id));
	function add(folder: Folder, label: string, operation: Source | (() => void)) {
		const source = typeof operation === 'function' ? undefined : operation;
		if (source)
			for (const action of entries.values()) {
				if (action.folder.id === folder.id && action.operation === source && action.label === label)
					return action.controller;
			}
		const preferred = source
			? scopedId(source.target.id, 'action', label)
			: scopedId(folder.id, 'action', String(inlineIndex++));
		const entry: Binding = { id: uniqueId(preferred, entries) };
		const action = { entry, folder, label, operation, controller: appearance(entry, changed) };
		bind(entry, readAction(action) ? nextId : undefined);
		entries.set(entry.id, action);
		return action.controller;
	}
	function deleteLayer(source: Source, missingOnly = false) {
		for (const [id, action] of entries) {
			if (
				action.operation === source &&
				action.folder.id === source.layer?.id &&
				(!missingOnly || !readAction(action))
			)
				entries.delete(id);
		}
	}
	return {
		reserve(label: string, defaultOpen = true): ManualFolder {
			const existing = manual.get(label);
			if (existing) return existing;
			const folder = { id: uniqueId(label, usedFolderIds()), label, defaultOpen };
			manual.set(label, folder);
			return folder;
		},
		setLayers(children: readonly GuiContainerChild[]) {
			const ids = new Set(children.map(({ gui }) => gui.id));
			for (const id of layers.keys()) if (!ids.has(id)) layers.delete(id);
			const used = usedFolderIds();
			layers = new Map(
				children.map(({ gui, implicit }) => {
					const id = layers.get(gui.id)?.id ?? uniqueId(gui.id, used);
					used.add(id);
					return [gui.id, { id, label: gui.label, defaultOpen: !implicit }];
				})
			);
			return layers;
		},
		read(sources: Iterable<Source>) {
			const folders = [...layers.values(), ...manual.values()];
			const data = new Map(
				folders.map(({ id, label, defaultOpen }) => {
					const controls: GuiControlData[] = [];
					const actions: GuiActionData[] = [];
					return [id, { id, label, defaultOpen, controls, actions }];
				})
			);
			const claims: { folder: Folder; order: number; entry: GuiControlData }[] = [];
			for (const { target, controls, stop } of sources) {
				if (!controls.size || !stop) continue;
				const values = target.read();
				for (const key of Object.keys(target.schema())) {
					const control = controls.get(key);
					if (!control?.folder) continue;
					const entry = readControl(control, values);
					if (!entry) continue;
					if (control.claim) claims.push({ ...control.claim, entry });
					else data.get(control.folder.id)?.controls.push(entry);
				}
			}
			for (const { folder, entry } of claims.sort((left, right) => left.order - right.order))
				data.get(folder.id)?.controls.push(entry);
			for (const action of entries.values()) {
				const { id, dispatchId, hidden, disabled, label } = action.entry;
				const operation = readAction(action);
				if (!dispatchId || hidden || !operation) continue;
				const fallback = typeof operation === 'function' ? action.label : operation.label;
				const actionData = {
					id,
					dispatchId,
					label: readLabel(label, fallback),
					disabled: !!disabled
				};
				data.get(action.folder.id)?.actions.push(actionData);
			}
			return [...data.values()].filter((folder) => folder.controls.length || folder.actions.length);
		},
		add,
		deleteLayer,
		sync(source: Source) {
			if (source.layer) {
				deleteLayer(source, true);
				for (const key of Object.keys(source.target.actions)) add(source.layer, key, source);
			}
			for (const action of entries.values()) {
				if (action.operation === source)
					bind(action.entry, readAction(action) ? nextId : undefined);
			}
		},
		clear() {
			manual.clear();
			layers.clear();
			entries.clear();
		},
		trigger(this: void, dispatchId: string) {
			if (!dispatchId) return;
			for (const action of entries.values()) {
				const { entry } = action;
				if (entry.dispatchId !== dispatchId || entry.hidden || entry.disabled) continue;
				const operation = readAction(action);
				if (typeof operation === 'function') operation();
				else operation?.run();
				return;
			}
		}
	};
}
