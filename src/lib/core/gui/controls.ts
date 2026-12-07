import { defineInput, resolveInput, type InputValues } from '../params';
import type { InputPrimitive, InputSchema } from '../params';
import type { GuiAction, GuiChoiceController, GuiControlData, GuiTarget } from './types';
export type Target = GuiTarget<InputSchema, string>;
type Field = InputSchema[string];
type Values = InputValues<InputSchema>;
type Edit = (value: InputPrimitive) => void;
export const scopedId = (...parts: string[]) =>
	parts.map((part) => part.replaceAll('%', '%25').replaceAll(':', '%3A')).join(':');
export class Entry {
	label?: string | (() => string);
	dispatchId?: string;
	hidden = false;
	disabled = false;
	readonly id: string;
	readonly appearance: ReturnType<typeof appearance>;
	constructor(id: string, changed: () => void) {
		this.id = id;
		this.appearance = appearance(this, changed);
	}
	bind(active: boolean, next: () => string) {
		this.dispatchId = active ? (this.dispatchId ?? next()) : undefined;
	}
	data(fallback: string) {
		const { id, dispatchId, label, disabled, hidden } = this;
		if (!dispatchId || hidden) return;
		const text = typeof label === 'function' ? label() : (label ?? fallback);
		return { id, dispatchId, label: text, disabled };
	}
}
function setters<T>(target: T, changed?: () => void) {
	return <K extends keyof T>(key: K, ...fixed: [T[K]] | []) =>
		function <C>(this: C, value?: T[K]) {
			target[key] = (fixed.length ? fixed[0] : value) as T[K];
			changed?.();
			return this;
		};
}
type Appearance = Pick<Entry, 'label' | 'hidden' | 'disabled'>;
function appearance(entry: Appearance, changed: () => void) {
	const set = setters(entry, changed);
	return {
		name: set('label'),
		hide: set('hidden', true),
		show: set('hidden', false),
		enable: set('disabled', false),
		disable: set('disabled', true)
	};
}
function fieldKind(field: Field) {
	if (field.kind !== 'choice') return field.kind ?? 'number';
	const type = typeof field.default;
	const mixed = field.options.some(({ value }) => typeof value !== type);
	return mixed ? 'choice:mixed' : `choice:${type}`;
}
export class Control extends Entry {
	claim?: { folder: string; order: number };
	folder?: string;
	field?: Field;
	kind?: string;
	activeKind?: string;
	fetched = false;
	allows: (value: string | number) => boolean = () => true;
	change?: Edit;
	finish?: Edit;
	readonly controller: GuiChoiceController;

	constructor(target: string, key: string, changed: () => void) {
		super(scopedId(target, key), changed);
		const listen = setters(this);
		this.controller = {
			...this.appearance,
			onChange: listen('change'),
			onFinishChange: listen('finish'),
			options: (subset) => {
				if (!this.kind?.startsWith('choice:'))
					throw new TypeError(`Parameter "${key}" is not a choice`);
				const keys = new Set(subset);
				this.allows = keys.has.bind(keys);
				changed();
				return this.controller;
			}
		};
	}
	deactivate() {
		this.field = this.folder = this.dispatchId = undefined;
		return this;
	}
	sync(field: Field, folder: string, next: () => string) {
		const kind = fieldKind(field);
		const pinned = this.fetched || this.claim;
		const mixedChoice = this.kind === 'choice:mixed' && field.kind === 'choice';
		if (pinned && this.kind && this.kind !== kind && !mixedChoice) return this.deactivate();
		if (!pinned || !this.kind) this.kind = kind;
		if (this.activeKind !== kind) this.dispatchId = undefined;
		Object.assign(this, { field, folder, activeKind: kind });
		this.bind(true, next);
		return this;
	}

	visible(values: Values) {
		const condition = this.field?.visibleWhen;
		if (!condition || !Object.hasOwn(values, condition.key)) return this.field;
		const value = values[condition.key];
		const visible = condition.oneOf?.includes(value) ?? value === condition.equals;
		return visible ? this.field : undefined;
	}
	edit(key: string, values: Values, value: unknown) {
		const field = this.visible(values);
		if (!field || this.hidden || this.disabled) return;
		if (field.kind === 'choice') {
			const option = field.options.find((item) => item.value === value);
			if (option && this.allows(option.value)) return option.value;
			return;
		}
		if (field.kind === 'boolean') return typeof value === 'boolean' ? value : undefined;
		if (typeof value !== 'number' || !Number.isFinite(value)) return;
		return resolveInput({ [key]: field }, { [key]: value })[key];
	}
	read(key: string, values: Values): GuiControlData | undefined {
		const field = this.visible(values);
		const data = field && this.data(field.label);
		if (!field || !data) return;
		const base = { ...data, key, description: field.description };
		const value = values[key];
		if (field.kind === 'boolean')
			return { ...base, kind: field.kind, default: field.default, value: value as boolean };
		if (field.kind === 'choice') {
			const options = [];
			for (const { value, label } of field.options)
				if (this.allows(value)) options.push({ value, label });
			const choice = { kind: 'choice' as const, default: field.default, options };
			return { ...base, ...choice, value: value as string | number };
		}
		const { min, max, step, unit, commit, default: initial } = field;
		const number = { kind: 'number' as const, min, max, step, unit, commit, default: initial };
		const displayValue = displayNumber(value as number, min, max, step);
		return { ...base, ...number, value: value as number, displayValue };
	}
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
let objectCount = 0;
export function createObjectTarget<const S extends InputSchema, A extends string = never>(
	schema: S,
	initial?: Partial<InputValues<NoInfer<S>>>,
	options?: { id?: string; label?: string; actions?: Readonly<Record<A, GuiAction>> }
): GuiTarget<S, A> {
	const definition = defineInput(schema) as S;
	let values = resolveInput(definition, initial);
	const listeners = new Set<() => void>();
	return {
		id: options?.id ?? `object-${++objectCount}`,
		label: options?.label ?? 'Parameters',
		schema: () => definition,
		read: () => ({ ...values }),
		set(patch) {
			const next = resolveInput(definition, { ...values, ...patch });
			if (Object.keys(next).every((key) => Object.is(next[key], values[key]))) return;
			values = next;
			for (const listener of [...listeners]) if (listeners.has(listener)) listener();
		},
		subscribe(listener) {
			listeners.add(listener);
			return () => void listeners.delete(listener);
		},
		actions: options?.actions ?? ({} as Readonly<Record<A, GuiAction>>)
	};
}
