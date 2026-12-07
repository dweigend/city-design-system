import { Entry, scopedId, type Control, type Target } from './controls';
import type { GuiActionData, GuiContainerChild, GuiControlData, GuiFolder } from './types';
type Folder = { id: string; label: string; defaultOpen: boolean; handle?: GuiFolder };
type FolderData = Omit<Folder, 'handle'> & { controls: GuiControlData[]; actions: GuiActionData[] };
export class Source {
	readonly controls = new Map<string, Control>();
	readonly selections: ((key: string) => boolean)[] = [];
	layer?: string;
	stop?: () => void;
	retained = false;
	writing = false;
	constructor(public target: Target) {}
	select(selection?: object) {
		const omit: unknown = selection && Object.getOwnPropertyDescriptor(selection, 'omit')?.value;
		const exclude = Array.isArray(omit);
		const keys = new Set(exclude ? omit : Object.keys(selection ?? {}));
		this.selections.push((key) => !selection || keys.has(key) !== exclude);
	}
	detach() {
		for (const [key, control] of this.controls)
			if (control.fetched) control.deactivate();
			else this.controls.delete(key);
		this.stop?.();
		this.stop = undefined;
		return this.controls.size;
	}
}
type Owner = Source | (() => void);
type Action = Entry & { folder: string; key: string; owner: Owner };
function operation({ owner, key }: Action) {
	if (typeof owner === 'function') return owner;
	const { actions } = owner.target;
	return Object.hasOwn(actions, key) ? actions[key] : undefined;
}
function uniqueId(preferred: string, used: Set<string>) {
	let id = preferred;
	for (let suffix = 1; used.has(id); suffix++) id = `${preferred}:${suffix}`;
	return id;
}
export function createLayout(nextId: () => string, changed: () => void) {
	let actions: Action[] = [];
	const manual: Folder[] = [];
	let layers = new Map<string, Folder>();
	let inlineIndex = 0;
	const folders = () => [...layers.values(), ...manual];
	function add(folder: string, key: string, owner: Owner, notify = false) {
		const inline = typeof owner === 'function';
		let action = inline
			? undefined
			: actions.find((a) => a.folder === folder && a.owner === owner && a.key === key);
		if (!action) {
			const target = inline ? folder : owner.target.id;
			const preferred = scopedId(target, 'action', inline ? String(inlineIndex++) : key);
			const id = uniqueId(preferred, new Set(actions.map((entry) => entry.id)));
			action = Object.assign(new Entry(id, changed), { folder, key, owner });
			action.bind(!!operation(action), nextId);
			actions.push(action);
		}
		if (notify) changed();
		return action.appearance;
	}
	return {
		reserve(label: string, defaultOpen = true): Folder {
			const existing = manual.find((folder) => folder.label === label);
			if (existing) return existing;
			const ids = new Set(folders().map((folder) => folder.id));
			const folder = { id: uniqueId(label, ids), label, defaultOpen };
			manual.push(folder);
			return folder;
		},
		setLayers(children: readonly GuiContainerChild[], targets: ReadonlyMap<string, Target>) {
			for (const id of layers.keys()) if (!targets.has(id)) layers.delete(id);
			const used = new Set(folders().map(({ id }) => id));
			const ordered = new Map<string, Folder>();
			for (const { gui, implicit } of children) {
				const id = layers.get(gui.id)?.id ?? uniqueId(gui.id, used);
				used.add(id);
				ordered.set(gui.id, { id, label: gui.label, defaultOpen: !implicit });
			}
			return (layers = ordered);
		},
		sync(source: Source, removeLayer = false) {
			actions = actions.filter((action) => {
				if (action.owner !== source) return true;
				const run = operation(action);
				if (action.folder === source.layer && (removeLayer || !run)) return false;
				action.bind(!!run, nextId);
				return true;
			});
			if (source.layer !== undefined && !removeLayer)
				for (const key of Object.keys(source.target.actions)) add(source.layer, key, source);
		},
		read(sources: Iterable<Source>) {
			const data = new Map<string, FolderData>();
			for (const { id, label, defaultOpen } of folders())
				data.set(id, { id, label, defaultOpen, controls: [], actions: [] });
			const claims: { folder: string; order: number; entry: GuiControlData }[] = [];
			for (const { target, controls, stop } of sources) {
				if (!controls.size || !stop) continue;
				const values = target.read();
				for (const key of Object.keys(target.schema())) {
					const control = controls.get(key);
					if (control?.folder === undefined) continue;
					const entry = control.read(key, values);
					if (!entry) continue;
					if (control.claim) claims.push({ ...control.claim, entry });
					else data.get(control.folder)?.controls.push(entry);
				}
			}
			for (const { folder, entry } of claims.sort((a, b) => a.order - b.order))
				data.get(folder)?.controls.push(entry);
			for (const action of actions) {
				const run = operation(action);
				const entry = run && action.data(typeof run === 'function' ? action.key : run.label);
				if (entry) data.get(action.folder)?.actions.push(entry);
			}
			return [...data.values()].filter((folder) => folder.controls.length || folder.actions.length);
		},
		add,
		trigger(this: void, dispatchId: string) {
			if (!dispatchId) return;
			const action = actions.find((entry) => entry.dispatchId === dispatchId);
			const run = action && !action.hidden && !action.disabled && operation(action);
			if (typeof run === 'function') run();
			else if (run) run.run();
		}
	};
}
