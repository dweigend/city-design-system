import { resolveInput, type InputPrimitive, type InputSchema, type InputValues } from '../params';
import { createAppearance, readLabel } from './appearance';
import { scopedId } from './identity';
import { displayNumber } from './number-display';
import type { GuiControlData } from './types';

type Field = InputSchema[string];
type Binding = 'number' | 'boolean' | 'choice:string' | 'choice:number' | 'choice:mixed';
type Claim = { folderId: string; order: number };
type Values = InputValues<InputSchema>;

export function createControl(targetId: string, key: string, changed: () => void) {
	const { state, controller } = createAppearance(changed);
	const control = {
		id: scopedId(targetId, key),
		key,
		state,
		fetched: false,
		binding: undefined as Binding | undefined,
		dispatchId: undefined as string | undefined,
		claim: undefined as Claim | undefined,
		folderId: undefined as string | undefined,
		field: undefined as Field | undefined,
		subset: undefined as ReadonlySet<string | number> | undefined,
		change: undefined as ((value: InputPrimitive) => void) | undefined,
		finish: undefined as ((value: InputPrimitive) => void) | undefined,
		controller: {
			...controller,
			onChange(fn: (value: InputPrimitive) => void) {
				control.change = fn;
				return this;
			},
			onFinishChange(fn: (value: InputPrimitive) => void) {
				control.finish = fn;
				return this;
			},
			options(subset: readonly (string | number)[]) {
				if (!control.binding?.startsWith('choice:')) {
					throw new TypeError(`Parameter "${key}" is not a choice`);
				}
				control.subset = new Set(subset);
				changed();
				return this;
			}
		}
	};
	return control;
}

export type Control = ReturnType<typeof createControl>;

function bindingOf(field: Field): Binding {
	if (field.kind !== 'choice') return field.kind ?? 'number';
	const type = typeof field.default === 'string' ? 'string' : 'number';
	if (field.options.some(({ value }) => typeof value !== type)) return 'choice:mixed';
	return `choice:${type}`;
}

function acceptsBinding(previous: Binding | undefined, field: Field, next: Binding): boolean {
	return (
		previous === undefined ||
		previous === next ||
		(previous === 'choice:mixed' && field.kind === 'choice')
	);
}

export function deactivateControl(control: Control) {
	control.field = control.folderId = control.dispatchId = undefined;
	return control;
}

export function bindControl(
	control: Control,
	field: Field | undefined,
	folderId: string | undefined,
	nextId: () => string,
	renew: () => Control
): Control {
	if (!field || folderId === undefined) return deactivateControl(control);
	const binding = bindingOf(field);
	const retained = control.claim !== undefined || control.fetched;
	if (!acceptsBinding(control.binding, field, binding)) {
		if (retained) return deactivateControl(control);
		control = renew();
	}
	if (!retained || control.binding === undefined) control.binding = binding;
	control.field = field;
	control.folderId = folderId;
	control.dispatchId ??= nextId();
	return control;
}

function isVisible(control: Control, values: Values): boolean {
	if (!control.state.visible || !control.field) return false;
	const condition = control.field.visibleWhen;
	if (!condition || !Object.hasOwn(values, condition.key)) return true;
	const value = values[condition.key];
	return condition.oneOf ? condition.oneOf.includes(value) : value === condition.equals;
}

function resolveControl(key: string, field: Field, value: unknown): InputPrimitive {
	return resolveInput({ [key]: field }, { [key]: value })[key];
}

function readChoice(
	field: Extract<Field, { kind: 'choice' }>,
	subset: Control['subset'],
	value: unknown
) {
	const option = field.options.find((option) => option.value === value);
	if (!option || (subset && !subset.has(option.value))) return;
	return option.value;
}

export function readEdit(
	control: Control,
	values: Values,
	value: unknown
): InputPrimitive | undefined {
	const { field, subset } = control;
	if (!field || control.state.disabled || !isVisible(control, values)) return;
	switch (field.kind) {
		case 'choice':
			return readChoice(field, subset, value);
		case 'boolean':
			return typeof value === 'boolean' ? value : undefined;
		default:
			if (typeof value === 'number' && Number.isFinite(value)) {
				return resolveControl(control.key, field, value);
			}
	}
}

export function readControl(control: Control, values: Values): GuiControlData | undefined {
	const { key, field, dispatchId, state } = control;
	if (!field || !dispatchId || !isVisible(control, values)) return;
	const value = values[key];
	const metadata = {
		id: control.id,
		key,
		dispatchId,
		label: readLabel(state.label, field.label),
		description: field.description,
		disabled: state.disabled
	};
	// The active schema field and the target's value at that key have the same kind.
	switch (field.kind) {
		case undefined:
		case 'number': {
			const { min, max, step, unit, commit } = field;
			const number = value as number;
			return {
				...metadata,
				kind: 'number',
				default: field.default,
				min,
				max,
				step,
				unit,
				commit,
				value: number,
				displayValue: displayNumber(number, field)
			};
		}
		case 'boolean':
			return { ...metadata, kind: field.kind, default: field.default, value: value as boolean };
		case 'choice': {
			const options = field.options
				.filter(({ value }) => !control.subset || control.subset.has(value))
				.map(({ value, label }) => ({ value, label }));
			return {
				...metadata,
				kind: field.kind,
				default: field.default,
				value: value as string | number,
				options
			};
		}
	}
}
