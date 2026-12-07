import { resolveInput, type InputPrimitive, type InputSchema, type InputValues } from '../params';
import type { Folder, GuiChoiceController, GuiControlData, Target } from './types';

type Field = InputSchema[string];
type Values = InputValues<InputSchema>;
type Label = string | (() => string);
type Kind = 'number' | 'boolean' | 'choice:string' | 'choice:number' | 'choice:mixed';
type Edit = (value: InputPrimitive) => void;

export const scopedId = (...parts: string[]) =>
	parts.map((part) => part.replaceAll('%', '%25').replaceAll(':', '%3A')).join(':');
export type Binding = {
	id: string;
	label?: Label;
	hidden?: boolean;
	disabled?: boolean;
	dispatchId?: string;
};
export function bind(entry: Binding, nextId?: () => string) {
	entry.dispatchId = nextId ? (entry.dispatchId ?? nextId()) : undefined;
}
export function appearance(entry: Binding, changed: () => void) {
	function set(patch: Partial<Binding>) {
		return function <T>(this: T) {
			Object.assign(entry, patch);
			changed();
			return this;
		};
	}
	return {
		name<T>(this: T, label: Label) {
			entry.label = label;
			changed();
			return this;
		},
		show: set({ hidden: false }),
		hide: set({ hidden: true }),
		enable: set({ disabled: false }),
		disable: set({ disabled: true })
	};
}
export function readLabel(label: Label | undefined, fallback: string) {
	return typeof label === 'function' ? label() : (label ?? fallback);
}

export type Control = Binding & {
	key: string;
	controller: GuiChoiceController;
	claim?: { folder: Folder; order: number };
	field?: Field;
	folder?: Folder;
	activeKind?: Kind;
	kind?: Kind;
	fetched?: boolean;
	subset?: ReadonlySet<string | number>;
	change?: Edit;
	finish?: Edit;
};
export type Source = {
	target: Target;
	controls: Map<string, Control>;
	selections: ((key: string) => boolean)[];
	layer?: Folder;
	stop?: () => void;
	retained?: boolean;
	writing?: boolean;
};

export function createControl(targetId: string, key: string, changed: () => void): Control {
	const state: Binding = { id: scopedId(targetId, key) };
	function edit(event: 'change' | 'finish') {
		return function <T>(this: T, callback: Edit) {
			control[event] = callback;
			return this;
		};
	}
	const controller: GuiChoiceController = {
		...appearance(state, changed),
		onChange: edit('change'),
		onFinishChange: edit('finish'),
		options(subset) {
			if (!control.kind?.startsWith('choice:'))
				throw new TypeError(`Parameter "${key}" is not a choice`);
			control.subset = new Set(subset);
			changed();
			return this;
		}
	};
	const control = Object.assign(state, { key, controller }) as Control;
	return control;
}
function fieldKind(field: Field): Kind {
	if (field.kind !== 'choice') return field.kind ?? 'number';
	const type = typeof field.default === 'string' ? 'string' : 'number';
	return field.options.some(({ value }) => typeof value !== type)
		? 'choice:mixed'
		: `choice:${type}`;
}
export function deactivate(control: Control) {
	control.field = control.folder = undefined;
	bind(control);
	return control;
}
export function bindControl(
	control: Control,
	field: Field,
	folder: Folder,
	nextId: () => string,
	renew: () => Control
) {
	const kind = fieldKind(field);
	const pinned = control.fetched || !!control.claim;
	const previous = control.kind;
	if (
		previous &&
		previous !== kind &&
		!(previous === 'choice:mixed' && kind.startsWith('choice:'))
	) {
		if (pinned) return deactivate(control);
		control = renew();
	}
	if (!pinned || !previous) control.kind = kind;
	if (control.activeKind !== kind) bind(control);
	Object.assign(control, { field, folder, activeKind: kind });
	bind(control, nextId);
	return control;
}
function visibleField({ field, dispatchId, hidden }: Control, values: Values) {
	if (!field || !dispatchId || hidden) return;
	const condition = field.visibleWhen;
	if (!condition || !Object.hasOwn(values, condition.key)) return field;
	const value = values[condition.key];
	if (condition.oneOf ? condition.oneOf.includes(value) : value === condition.equals) return field;
}
export function readEdit(control: Control, values: Values, value: unknown) {
	const { disabled, subset, key } = control;
	const field = visibleField(control, values);
	if (!field || disabled) return;
	if (field.kind === 'choice') {
		const option = field.options.find((item) => item.value === value);
		if (option && (!subset || subset.has(option.value))) return option.value;
	} else if (field.kind === 'boolean') {
		if (typeof value === 'boolean') return value;
	} else if (typeof value === 'number' && Number.isFinite(value)) {
		return resolveInput({ [key]: field }, { [key]: value })[key];
	}
}
export function readControl(control: Control, values: Values): GuiControlData | undefined {
	const { key, id, dispatchId, label, disabled, subset } = control;
	const field = visibleField(control, values);
	if (!field || !dispatchId) return;
	const base = {
		id,
		key,
		dispatchId,
		label: readLabel(label, field.label),
		description: field.description,
		disabled: !!disabled
	};
	const value = values[key];
	if (field.kind === 'boolean')
		return { ...base, kind: 'boolean', default: field.default, value: value as boolean };
	if (field.kind === 'choice') {
		const options = field.options
			.filter(({ value }) => !subset || subset.has(value))
			.map(({ value, label }) => ({ value, label }));
		return {
			...base,
			kind: 'choice',
			default: field.default,
			value: value as string | number,
			options
		};
	}
	const { min, max, step, unit, commit } = field;
	const number = value as number;
	return {
		...base,
		kind: 'number',
		default: field.default,
		min,
		max,
		step,
		unit,
		commit,
		value: number,
		displayValue: displayNumber(number, min, max, step)
	};
}
function decimalPlaces(value: number) {
	const [mantissa, exponent = '0'] = String(value).split('e');
	return Math.max(0, (mantissa.split('.')[1]?.length ?? 0) - Number(exponent));
}
function displayNumber(value: number, min: number, max: number, step: number) {
	const digits = Math.max(decimalPlaces(step), decimalPlaces(min));
	const fixedLimit = /* Exact arithmetic: Number.toFixed fraction digit limit. */ 100;
	if (digits > fixedLimit) return String(value);
	const fixed = value.toFixed(digits);
	const rounded = Number(fixed);
	if (rounded === value) return fixed;
	// Reproduce step snapping without the default shortcut or rounding away a capped bound.
	const bounded = Math.max(min, Math.min(max, rounded));
	const snapped = Math.min(max, min + Math.round((bounded - min) / step) * step);
	return value !== max && Object.is(snapped, value) ? fixed : String(value);
}
