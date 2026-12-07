import { createAppearance, readLabel } from './appearance';
import { scopedId, uniqueId } from './identity';
import type { GuiAction, GuiActionData } from './types';
import type { Source } from './source';

type TargetAction = { source: Source; key: string };

function createAction(
	id: string,
	folderId: string,
	fallbackLabel: string,
	read: () => GuiAction | undefined,
	changed: () => void,
	target?: TargetAction
) {
	const { state, controller } = createAppearance(changed);
	const action = {
		id,
		folderId,
		target,
		controller,
		dispatchId: undefined as string | undefined,
		sync(nextId: () => string) {
			if (read()) action.dispatchId ??= nextId();
			else action.dispatchId = undefined;
		},
		data(): GuiActionData | undefined {
			const dispatchId = action.dispatchId;
			const operation = read();
			if (!dispatchId || !state.visible || !operation) return;
			const fallback = typeof operation === 'function' ? fallbackLabel : operation.label;
			return { id, dispatchId, label: readLabel(state.label, fallback), disabled: state.disabled };
		},
		trigger() {
			if (!state.visible || state.disabled) return;
			const operation = read();
			if (typeof operation === 'function') operation();
			else operation?.run();
		}
	};
	return action;
}

export type Action = ReturnType<typeof createAction>;

export function createActions(nextId: () => string, changed: () => void) {
	const entries = new Map<string, Action>();
	let inlineIndex = 0;

	function add(
		folderId: string,
		preferredId: string,
		label: string,
		read: () => GuiAction | undefined,
		target?: TargetAction
	) {
		const id = uniqueId(preferredId, new Set(entries.keys()));
		const action = createAction(id, folderId, label, read, changed, target);
		action.sync(nextId);
		entries.set(id, action);
		return action;
	}

	function addTarget(folderId: string, source: Source, key: string) {
		for (const action of entries.values()) {
			if (action.folderId !== folderId || action.target?.source !== source) continue;
			if (action.target.key === key) return action;
		}
		const id = scopedId(source.target.id, 'action', key);
		return add(folderId, id, key, () => readAction(source, key), { source, key });
	}

	function addInline(folderId: string, label: string, run: () => void) {
		return add(folderId, scopedId(folderId, 'action', String(inlineIndex++)), label, () => run);
	}

	function syncLayer(source: Source, folderId: string) {
		for (const [key, id] of source.layerActions) {
			if (readAction(source, key)) continue;
			entries.delete(id);
			source.layerActions.delete(key);
		}
		for (const key of Object.keys(source.target.actions)) {
			if (source.layerActions.has(key)) continue;
			source.layerActions.set(key, addTarget(folderId, source, key).id);
		}
	}

	function sync(source: Source) {
		if (source.layer !== undefined) syncLayer(source, source.layer);
		for (const action of entries.values()) {
			if (action.target?.source === source) action.sync(nextId);
		}
	}

	function deleteLayer(source: Source) {
		for (const id of source.layerActions.values()) entries.delete(id);
		source.layerActions.clear();
	}

	function trigger(dispatchId: string) {
		if (!dispatchId) return;
		for (const action of entries.values()) {
			if (action.dispatchId === dispatchId) return action.trigger();
		}
	}

	return { entries, addTarget, addInline, sync, deleteLayer, trigger };
}

function readAction(source: Source, key: string): GuiAction | undefined {
	const { actions } = source.target;
	return Object.hasOwn(actions, key) ? actions[key] : undefined;
}
