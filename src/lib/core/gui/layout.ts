import type { Action } from './action';
import { readControl } from './control';
import { uniqueId } from './identity';
import type { Source } from './source';
import type { GuiActionData, GuiContainerChild, GuiControlData, GuiFolderData } from './types';

type Folder = { id: string; label: string; defaultOpen: boolean };

export function createFolders() {
	const manual = new Map<string, Folder>();
	let layers = new Map<string, Folder>();

	function usedIds() {
		return new Set([...layers.values(), ...manual.values()].map(({ id }) => id));
	}

	function add(label: string, defaultOpen = true): string {
		const existing = manual.get(label);
		if (existing) return existing.id;
		const id = uniqueId(label, usedIds());
		manual.set(label, { id, label, defaultOpen });
		return id;
	}

	function setLayers(children: readonly GuiContainerChild[]) {
		const ids = new Set(children.map(({ gui }) => gui.id));
		for (const id of layers.keys()) {
			if (!ids.has(id)) layers.delete(id);
		}
		const used = usedIds();
		layers = new Map(
			children.map(({ gui, implicit }) => {
				const id = layers.get(gui.id)?.id ?? uniqueId(gui.id, used);
				used.add(id);
				return [gui.id, { id, label: gui.label, defaultOpen: !implicit }];
			})
		);
		return layers;
	}

	function read(sources: ReadonlyMap<string, Source>, actions: ReadonlyMap<string, Action>) {
		return readFolders([...layers.values(), ...manual.values()], sources, actions);
	}

	function clear() {
		manual.clear();
		layers.clear();
	}

	return { add, setLayers, read, clear };
}

function readFolders(
	folders: readonly Folder[],
	sources: ReadonlyMap<string, Source>,
	actions: ReadonlyMap<string, Action>
): readonly GuiFolderData[] {
	const data = new Map(
		folders.map((folder) => [
			folder.id,
			{ ...folder, controls: [] as GuiControlData[], actions: [] as GuiActionData[] }
		])
	);
	const claimed: { folderId: string; order: number; entry: GuiControlData }[] = [];
	for (const source of sources.values()) {
		for (const { folderId, claim, entry } of readSourceControls(source)) {
			if (claim) claimed.push({ folderId, order: claim.order, entry });
			else data.get(folderId)?.controls.push(entry);
		}
	}
	for (const { folderId, entry } of claimed.sort((a, b) => a.order - b.order)) {
		data.get(folderId)?.controls.push(entry);
	}
	for (const action of actions.values()) {
		const entry = action.data();
		if (entry) data.get(action.folderId)?.actions.push(entry);
	}
	return [...data.values()].filter(({ controls, actions }) => controls.length || actions.length);
}

function* readSourceControls({ target, controls, stop }: Source) {
	if (controls.size === 0 || !stop) return;
	const values = target.read();
	for (const key of Object.keys(target.schema())) {
		const control = controls.get(key);
		if (!control || control.folderId === undefined) continue;
		const entry = readControl(control, values);
		if (entry) yield { folderId: control.folderId, claim: control.claim, entry };
	}
}
