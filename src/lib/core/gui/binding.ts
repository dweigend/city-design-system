import { resolveInput, type InputPrimitive, type InputSchema, type InputValues } from '../params';
import type { Folder, GuiChoiceController, GuiControlData } from './types';

type Field = InputSchema[string];
type ChoiceField = Extract<Field, { kind: 'choice' }>;
type Values = InputValues<InputSchema>;
type Label = string | (() => string);
type Kind = 'number' | 'boolean' | 'choice:string' | 'choice:number' | 'choice:mixed';
type ControlField = { field: Field; folder: Folder };
type EditCallback = (value: InputPrimitive) => void;

export function scopedId(...parts: string[]) {
	return parts.map((part) => part.replaceAll('%', '%25').replaceAll(':', '%3A')).join(':');
}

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
	function toggle(key: 'hidden' | 'disabled', value: boolean) {
		return function <T>(this: T) {
			entry[key] = value;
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
		show: toggle('hidden', false),
		hide: toggle('hidden', true),
		enable: toggle('disabled', false),
		disable: toggle('disabled', true)
	};
}

export function readLabel(label: Label | undefined, fallback: string) {
	return typeof label === 'function' ? label() : (label ?? fallback);
}

export type Control = {
	entry: Binding;
	key: string;
	controller: GuiChoiceController;
	claim?: { folder: Folder; order: number };
	bound?: ControlField & { kind: Kind };
	fetched?: boolean;
	kind?: Kind;
	subset?: ReadonlySet<string | number>;
	change?: EditCallback;
	finish?: EditCallback;
};

export function createControl(targetId: string, key: string, changed: () => void): Control {
	const entry: Binding = { id: scopedId(targetId, key) };
	const controller: GuiChoiceController = {
		...appearance(entry, changed),
		onChange: onEdit('change'),
		onFinishChange: onEdit('finish'),
		options(subset) {
			if (!control.kind?.startsWith('choice:'))
				throw new TypeError(`Parameter "${key}" is not a choice`);
			control.subset = new Set(subset);
			changed();
			return this;
		}
	};
	const control: Control = { entry, key, controller };
	function onEdit(event: 'change' | 'finish') {
		return function <T>(this: T, callback: EditCallback) {
			control[event] = callback;
			return this;
		};
	}

	return control;
}

function fieldKind(field: Field): Kind {
	if (field.kind !== 'choice') return field.kind ?? 'number';
	const type = typeof field.default === 'string' ? 'string' : 'number';
	const mixed = field.options.some(({ value }) => typeof value !== type);
	return mixed ? 'choice:mixed' : `choice:${type}`;
}

export function deactivate(control: Control) {
	control.bound = undefined;
	bind(control.entry);
	return control;
}

export function bindControl(
	control: Control,
	bound: ControlField,
	nextId: () => string,
	renew: () => Control
) {
	const kind = fieldKind(bound.field);
	const retained = control.fetched || !!control.claim;
	if (!compatible(control.kind, kind)) {
		if (retained) return deactivate(control);
		control = renew();
	}
	if (!retained || !control.kind) control.kind = kind;
	if (control.bound && control.bound.kind !== kind) bind(control.entry);
	control.bound = { ...bound, kind };
	bind(control.entry, nextId);
	return control;
}

function compatible(previous: Kind | undefined, next: Kind) {
	return (
		!previous || previous === next || (previous === 'choice:mixed' && next.startsWith('choice:'))
	);
}

function visible(field: Field, values: Values) {
	const condition = field.visibleWhen;
	if (!condition || !Object.hasOwn(values, condition.key)) return true;
	const value = values[condition.key];
	return condition.oneOf ? condition.oneOf.includes(value) : value === condition.equals;
}

export function readEdit(control: Control, values: Values, value: unknown) {
	const { bound, entry, subset, key } = control;
	if (!bound || entry.hidden || entry.disabled || !visible(bound.field, values)) return;
	const { field } = bound;
	if (field.kind === 'choice') return readChoice(field.options, subset, value);
	if (field.kind === 'boolean') return typeof value === 'boolean' ? value : undefined;
	if (typeof value === 'number' && Number.isFinite(value)) {
		return resolveInput({ [key]: field }, { [key]: value })[key];
	}
}

function readChoice(options: ChoiceField['options'], subset: Control['subset'], value: unknown) {
	const option = options.find((item) => item.value === value);
	if (option && (!subset || subset.has(option.value))) return option.value;
}

export function readControl(control: Control, values: Values): GuiControlData | undefined {
	const { bound, key, entry } = control;
	const field = bound?.field;
	const { id, dispatchId } = entry;
	if (!field || !dispatchId || entry.hidden || !visible(field, values)) return;
	const value = values[key];
	const common = {
		id,
		key,
		dispatchId,
		label: readLabel(entry.label, field.label),
		description: field.description,
		disabled: !!entry.disabled
	};
	// The active schema field and the stored value at that key have the same kind.
	if (field.kind === 'boolean')
		return { ...common, kind: field.kind, default: field.default, value: value as boolean };
	if (field.kind === 'choice') {
		const options = field.options
			.filter(({ value }) => !control.subset || control.subset.has(value))
			.map(({ value, label }) => ({ value, label }));
		const choice = value as string | number;
		return { ...common, kind: field.kind, default: field.default, value: choice, options };
	}
	const { min, max, step, unit, commit } = field;
	const numeric = { default: field.default, min, max, step, unit, commit };
	const number = value as number;
	const displayValue = displayNumber(number, field);
	return { ...common, kind: 'number', ...numeric, value: number, displayValue };
}

function decimalPlaces(value: number) {
	const [mantissa, exponent = '0'] = String(value).split('e');
	return Math.max(0, (mantissa.split('.')[1]?.length ?? 0) - Number(exponent));
}

function displayNumber(value: number, { min, max, step }: Extract<Field, { unit: string }>) {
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
