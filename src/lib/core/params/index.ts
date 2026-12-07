/** Module: Defines parameter schemas and resolves player overrides. */
import { defaults } from '../../../config/inputs';
import { uint32Limit } from '../random';

type InputMetadata = Readonly<{
	group?: string;
	description?: string;
	commit?: 'live' | 'release';
}>;

/** A serializable value that a visibility condition can compare. Numbers must be finite. */
export type InputPrimitive = string | number | boolean;

/** A visibility condition for a mixed input field. An absent referenced key leaves it visible. */
export type InputVisibility = Readonly<
	| { key: string; equals: InputPrimitive; oneOf?: never }
	| { key: string; oneOf: readonly InputPrimitive[]; equals?: never }
>;

type RejectVisibility<F> = 'visibleWhen' extends keyof F
	? { readonly visibleWhen: never }
	: unknown;
type RejectSchemaVisibility<S> = { readonly [K in keyof S]: RejectVisibility<S[K]> };

type NumberParam = InputMetadata &
	Readonly<{
		label: string;
		unit: string;
		default: number;
		min: number;
		max: number;
		step: number;
	}>;
/** A named table of numeric parameter metadata. */
export type ParameterSchema = Readonly<Record<string, NumberParam>>;

type BooleanParam = InputMetadata & Readonly<{ kind: 'boolean'; label: string; default: boolean }>;
type ChoiceValue = string | number;
type ChoiceOption<V extends ChoiceValue> = Readonly<{ value: V; label: string }>;
type ChoiceParam<V extends ChoiceValue> = InputMetadata &
	Readonly<{
		kind: 'choice';
		label: string;
		default: V;
		options: readonly ChoiceOption<V>[];
	}>;
type InputParam = (
	(NumberParam & { readonly kind?: 'number' }) | BooleanParam | ChoiceParam<ChoiceValue>
) & { readonly visibleWhen?: InputVisibility };

/** A named table of numeric, boolean and choice parameters. */
export type InputSchema = Readonly<Record<string, InputParam>>;

type InputValue<F> = F extends ChoiceParam<infer V> ? V : F extends BooleanParam ? boolean : number;

/** Resolved values in schema order and units, with choice literals preserved. */
export type InputValues<S extends InputSchema> = {
	readonly [K in keyof S]: InputValue<S[K]>;
};

type DefinedVisibility<V> = V extends {
	readonly key: infer K;
	readonly oneOf: readonly (infer T)[];
}
	? Readonly<{ key: K; oneOf: readonly T[] }>
	: V extends object
		? Readonly<V>
		: V;
type DefinedField<F> = {
	readonly [P in keyof F]: P extends 'visibleWhen' ? DefinedVisibility<F[P]> : F[P];
};
type DefinedSchema<S> = { readonly [K in keyof S]: DefinedField<S[K]> };
type Values<S extends ParameterSchema> = { readonly [K in keyof S]: number };

type ChoiceFieldInput = {
	readonly label: string;
	readonly default: ChoiceValue;
	readonly options: readonly ChoiceOption<ChoiceValue>[];
} & InputMetadata;

/** Defines a detached choice field. The options determine the allowed default and value type. */
export function defineChoice<const Field extends ChoiceFieldInput>(
	field: Field & {
		readonly default: NoInfer<Field['options'][number]['value']>;
	} & RejectVisibility<Field>
): ChoiceParam<Field['options'][number]['value']> {
	rejectVisibility(field, field.label);
	return freezeChoice({ ...field, kind: 'choice' }, field.label);
}

function rejectVisibility(field: object, key: string) {
	if ('visibleWhen' in field)
		throw new TypeError(`Parameter "${key}" only supports visibleWhen in defineInput`);
}

function readDataProperty(field: object, key: string, path: string): unknown {
	const descriptor = Object.getOwnPropertyDescriptor(field, key);
	if (!descriptor || !Object.hasOwn(descriptor, 'value'))
		throw new TypeError(`${path}: expected a data property`);
	return descriptor.value;
}

function readInputPrimitive(value: unknown, path: string): InputPrimitive {
	if (typeof value === 'string' || typeof value === 'boolean') return value;
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	throw new TypeError(`${path}: expected a string, boolean or finite number`);
}

function readVisibilityOptions(value: unknown, path: string, limit: number) {
	if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || !value.length)
		throw new TypeError(`${path}: expected a non-empty array`);
	if (value.length > limit) throw new TypeError(`${path}: allows at most ${limit} entries`);
	if (Reflect.ownKeys(value).length !== value.length + 1)
		throw new TypeError(`${path}: expected a dense array without extra keys`);
	const entries: InputPrimitive[] = [];
	for (let index = 0; index < value.length; index++) {
		const at = `${path}[${index}]`;
		entries.push(readInputPrimitive(readDataProperty(value, String(index), at), at));
	}
	return Object.freeze(entries);
}

function readVisibilityKey(value: object, path: string): string {
	const key = readDataProperty(value, 'key', `${path}.key`);
	if (typeof key !== 'string' || key.length === 0)
		throw new TypeError(`${path}.key: expected non-empty text`);
	return key;
}

/** Reads a detached, frozen visibility condition from plain data without invoking accessors.
 * The optional limit caps the number of oneOf entries. Malformed conditions throw TypeError
 * with the supplied diagnostic path.
 */
export function readInputVisibility(
	value: unknown,
	path: string,
	limit = Infinity
): InputVisibility {
	if (!value || typeof value !== 'object') throw new TypeError(`${path}: expected a plain object`);
	const prototype: unknown = Object.getPrototypeOf(value);
	if (prototype !== Object.prototype && prototype !== null)
		throw new TypeError(`${path}: expected a plain object`);
	const hasEquals = Object.hasOwn(value, 'equals');
	const hasOneOf = Object.hasOwn(value, 'oneOf');
	if (Reflect.ownKeys(value).length !== 2 || !Object.hasOwn(value, 'key') || hasEquals === hasOneOf)
		throw new TypeError(`${path}: expected key and exactly one of equals or oneOf`);
	const key = readVisibilityKey(value, path);
	if (hasEquals) {
		const at = `${path}.equals`;
		return Object.freeze({
			key,
			equals: readInputPrimitive(readDataProperty(value, 'equals', at), at)
		});
	}
	const at = `${path}.oneOf`;
	return Object.freeze({
		key,
		oneOf: readVisibilityOptions(readDataProperty(value, 'oneOf', at), at, limit)
	});
}

function freezeChoice<V extends ChoiceValue>(field: ChoiceParam<V>, key: string): ChoiceParam<V> {
	const options = field.options;
	if (typeof field.label !== 'string' || !Array.isArray(field.options)) {
		throw new TypeError(`Invalid metadata for parameter "${key}"`);
	}
	const values = new Set<V>();
	for (const option of options) {
		if (
			typeof option?.label !== 'string' ||
			(typeof option.value !== 'string' && !Number.isFinite(option.value))
		) {
			throw new TypeError(`Invalid choice option for parameter "${key}"`);
		}
		if (values.has(option.value)) {
			throw new RangeError(`Duplicate option for parameter "${key}"`);
		}
		values.add(option.value);
	}
	if (!values.has(field.default)) {
		throw new RangeError(`Default must be an option for parameter "${key}"`);
	}
	return Object.freeze({
		...field,
		options: Object.freeze(options.map((option) => Object.freeze({ ...option })))
	});
}

function freezeNumber(key: string, field: NumberParam): NumberParam {
	const { label, unit, min, max, step, default: value } = field;
	if (
		typeof label !== 'string' ||
		typeof unit !== 'string' ||
		![min, max, step, value].every((number) => typeof number === 'number')
	) {
		throw new TypeError(`Invalid metadata for parameter "${key}"`);
	}
	if (
		![min, max, step, value].every(Number.isFinite) ||
		step <= 0 ||
		min > max ||
		value < min ||
		value > max ||
		(max - min) / step > Number.MAX_SAFE_INTEGER
	) {
		throw new RangeError(`Invalid bounds, step or default for parameter "${key}"`);
	}
	return Object.freeze({ ...field });
}

/** Validates numeric fields in their declared units and returns a detached, frozen schema.
 * Invalid metadata types throw TypeError. Invalid bounds, steps or defaults throw RangeError.
 * Leaves the source schema and fields untouched.
 */
export function defineParams<const S extends ParameterSchema>(
	schema: S & RejectSchemaVisibility<S>
): DefinedSchema<S> {
	const fields = Object.entries(schema).map(([key, field]) => {
		rejectVisibility(field, key);
		return [key, freezeNumber(key, field)];
	});
	// The mapping retains each input key and clones its field without changing its values.
	return Object.freeze(Object.fromEntries(fields)) as DefinedSchema<S>;
}

/** Validates and freezes mixed input metadata, detaching choice options and visibility conditions.
 * Invalid visibility conditions throw TypeError. Conditions never affect value resolution.
 */
export function defineInput<const S extends InputSchema>(schema: S): DefinedSchema<S> {
	const fields = Object.entries(schema).map(([key, input]) => {
		const path = `inputs.${key}.visibleWhen`;
		const visibleWhen =
			'visibleWhen' in input
				? readInputVisibility(readDataProperty(input, 'visibleWhen', path), path)
				: undefined;
		const field = visibleWhen ? { ...input, visibleWhen } : input;
		switch (field.kind) {
			case undefined:
			case 'number':
				return [key, freezeNumber(key, field)];
			case 'boolean':
				if (typeof field.label !== 'string' || typeof field.default !== 'boolean') {
					throw new TypeError(`Invalid metadata for parameter "${key}"`);
				}
				return [key, Object.freeze({ ...field })];
			case 'choice':
				return [key, freezeChoice(field, key)];
			default:
				throw new TypeError(`Unknown kind for parameter "${key}"`);
		}
	});
	return Object.freeze(Object.fromEntries(fields)) as DefinedSchema<S>;
}

function validateOverrideKeys(schema: InputSchema, overrides: object) {
	for (const key of Reflect.ownKeys(overrides)) {
		if (typeof key !== 'string' || !Object.hasOwn(schema, key)) {
			throw new TypeError(`Unknown parameter "${String(key)}"`);
		}
	}
}

function resolveNumber(key: string, field: NumberParam, value: unknown): number {
	const { min, max, step, default: fallback } = field;
	if (typeof value !== 'number') throw new TypeError(`Parameter "${key}" must be numeric`);
	if (!Number.isFinite(value)) throw new RangeError(`Parameter "${key}" must be finite`);
	if (value === fallback) return fallback;
	const bounded = Math.max(min, Math.min(max, value));
	const snapped = min + Math.round((bounded - min) / step) * step;
	return Math.min(max, snapped);
}

/** Returns detached numbers in schema order and units, using defaults for omitted keys.
 * Clamps supplied values to inclusive bounds, then snaps to the nearest step from min
 * in floating-point arithmetic (ties toward max), capped at max. A supplied value equal to
 * the declared default keeps that value so saved results replay exactly. Inputs stay untouched.
 * Unknown keys and non-numbers throw TypeError. Non-finite numbers throw RangeError.
 */
export function resolveParams<const S extends ParameterSchema>(
	schema: S,
	overrides: Partial<Values<NoInfer<S>>> = {}
): Values<S> {
	validateOverrideKeys(schema, overrides);
	const values = Object.entries(schema).map(([key, field]) => [
		key,
		Object.hasOwn(overrides, key) ? resolveNumber(key, field, overrides[key]) : field.default
	]);
	// Each schema key contributes exactly one number.
	return Object.fromEntries(values) as Values<S>;
}

function resolveBoolean(value: unknown, fallback: boolean): boolean {
	if (value === true || value === 1 || value === 'true' || value === '1') return true;
	if (value === false || value === 0 || value === 'false' || value === '0') return false;
	return fallback;
}

/** Resolves mixed overrides and fills omitted keys from the schema. Numbers follow resolveParams.
 * Choices use exact value matching. Booleans accept true/false, 1/0 and their string forms.
 * Unrecognized choice or boolean inputs use the declared default. Unknown keys throw TypeError.
 */
export function resolveInput<const S extends InputSchema>(
	schema: S,
	overrides: Partial<Record<keyof NoInfer<S>, unknown>> = {}
): InputValues<S> {
	validateOverrideKeys(schema, overrides);
	const values = Object.entries(schema).map(([key, field]) => {
		if (!Object.hasOwn(overrides, key)) return [key, field.default];
		const value = overrides[key as keyof NoInfer<S>];
		switch (field.kind) {
			case undefined:
			case 'number':
				return [key, resolveNumber(key, field, value)];
			case 'boolean':
				return [key, resolveBoolean(value, field.default)];
			case 'choice':
				if (value === field.default) return [key, field.default];
				return [
					key,
					field.options.find((option) => option.value === value)?.value ?? field.default
				];
		}
	});
	return Object.fromEntries(values) as InputValues<S>;
}

/** Creates the city block preset. Height and width are bounding-box meters, and complexity
 * is unitless. The caller owns the frozen schema and can reuse it across resolutions. */
export function createBlockInputs() {
	return defineParams({
		height: {
			label: 'Height',
			unit: 'm',
			default: defaults.blockHeightDefaultM,
			min: defaults.blockHeightMinM,
			max: defaults.blockHeightMaxM,
			step: defaults.blockHeightStepM
		},
		width: {
			label: 'Width',
			unit: 'm',
			default: defaults.blockWidthDefaultM,
			min: defaults.blockWidthMinM,
			max: defaults.blockWidthMaxM,
			step: defaults.blockWidthStepM
		},
		complexity: {
			label: 'Complexity',
			unit: '',
			default: defaults.blockComplexityDefaultRatio,
			min: defaults.blockComplexityMinRatio,
			max: defaults.blockComplexityMaxRatio,
			step: defaults.blockComplexityStepRatio
		}
	});
}

/** Creates an unsigned 32-bit seed input for deterministic demos. */
export function createSeedInput(value: number) {
	return {
		label: 'Seed',
		unit: '',
		default: value,
		min: /* Exact arithmetic: the smallest unsigned integer is zero. */ 0,
		max: uint32Limit - 1,
		step: /* Exact arithmetic: seeds are consecutive integers. */ 1,
		description: 'Seed for the deterministic generator.'
	} satisfies NumberParam;
}
