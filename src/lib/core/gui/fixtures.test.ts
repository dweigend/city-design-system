import { defineInput, type InputSchema, type InputValues } from '../params';
import {
	createObjectTarget,
	type GuiAction,
	type GuiContainer,
	type GuiContainerChild,
	type GuiSnapshot,
	type GuiTarget
} from './index';

export const height = { label: 'Height', unit: 'm', min: 0, max: 10, step: 1, default: 1 };
export const show = { kind: 'boolean', label: 'Show', default: true } as const;
export const material = {
	kind: 'choice',
	label: 'Material',
	default: 'clay',
	options: [
		{ value: 'clay', label: 'Clay' },
		{ value: 'wood', label: 'Wood' },
		{ value: 'stone', label: 'Stone' }
	]
} as const;

export function createPart<A extends string = never>(
	schema: InputSchema,
	options: { id: string; label?: string; actions?: Readonly<Record<A, GuiAction>> } = { id: 'part' }
) {
	let part = createObjectTarget(defineInput(schema), undefined, options);
	const listeners = new Set<() => void>();
	const writes: { patch: Partial<InputValues<InputSchema>>; final: boolean }[] = [];
	const publish = () => {
		for (const listener of listeners) listener();
	};
	let unsubscribe = part.subscribe(publish);
	const target: GuiTarget<InputSchema, A> = {
		id: part.id,
		label: part.label,
		schema: () => part.schema(),
		read: () => part.read(),
		actions: part.actions,
		set(patch, { final } = { final: true }) {
			writes.push({ patch, final });
			part.set(patch, { final });
		},
		subscribe(fn) {
			listeners.add(fn);
			return () => {
				listeners.delete(fn);
			};
		}
	};
	return {
		target,
		writes,
		listeners,
		setSchema(schema: InputSchema) {
			const values = Object.fromEntries(
				Object.entries(part.read()).filter(
					([key]) =>
						Object.hasOwn(schema, key) &&
						(schema[key].kind ?? 'number') === (part.schema()[key].kind ?? 'number')
				)
			);
			unsubscribe();
			part = createObjectTarget(defineInput(schema), values, options);
			unsubscribe = part.subscribe(publish);
			publish();
		}
	};
}

export function controls(data: GuiSnapshot) {
	return data.folders.flatMap(({ controls }) => controls);
}

export function dispatchOf(data: GuiSnapshot, key: string): string {
	const control = controls(data).find(({ key: entryKey }) => entryKey === key);
	if (!control) throw new Error(`Missing control: ${key}`);
	return control.dispatchId;
}

export function createContainer(initial: readonly GuiContainerChild[]) {
	let children = initial;
	const listeners = new Set<() => void>();
	const container: GuiContainer = {
		id: 'scene',
		label: 'Scene',
		children: () => children,
		subscribe(fn) {
			listeners.add(fn);
			return () => {
				listeners.delete(fn);
			};
		}
	};
	return {
		container,
		listeners,
		setChildren(next: readonly GuiContainerChild[]) {
			children = next;
			for (const listener of [...listeners]) listener();
		}
	};
}
