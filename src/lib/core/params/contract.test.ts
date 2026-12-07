import { expect, expectTypeOf, test } from 'bun:test';
import {
	createBlockInputs,
	defineChoice,
	defineInput,
	defineParams,
	resolveInput,
	resolveParams,
	type ParameterSchema
} from '$lib/core/params';

const blockInputs = createBlockInputs();

test('returns defaults and detaches a schema from its caller', () => {
	const field = { label: 'Radius', unit: 'm', default: 2, min: 1, max: 3, step: 0.25 };
	const schema = defineParams({ radius: field });
	field.default = 3;
	expect(Object.isFrozen(schema)).toBe(true);
	expect(Object.isFrozen(schema.radius)).toBe(true);
	expect(schema.radius).not.toBe(field);
	expect(resolveParams(schema)).toEqual({ radius: 2 });
	expect(resolveParams(schema)).not.toBe(resolveParams(schema));
	expect(resolveParams(blockInputs)).toEqual({ height: 4, width: 9, complexity: 0.5 });
});

test('accepts both inclusive bounds of all three shared inputs', () => {
	const min = { height: 1, width: 1, complexity: 0 };
	const max = { height: 32, width: 32, complexity: 1 };
	expect(resolveParams(blockInputs, min)).toEqual(min);
	expect(resolveParams(blockInputs, max)).toEqual(max);
	expect(resolveParams(blockInputs, { height: -4, width: -1, complexity: -0.1 })).toEqual(min);
	expect(resolveParams(blockInputs, { height: 40, width: 33, complexity: 2 })).toEqual(max);
});

test('snaps to steps from the lower bound and rejects invalid override values', () => {
	expect(resolveParams(blockInputs, { height: 2.49, width: 8.26, complexity: 0.523 })).toEqual({
		height: 2.5,
		width: 8.3,
		complexity: 0.52
	});
	const field = { label: 'Radius', unit: 'm', default: 1.25, min: 1.25, max: 3, step: 0.5 };
	expect(resolveParams(defineParams({ radius: field }), { radius: 1.5 })).toEqual({ radius: 1.75 });
	expect(() => resolveParams(blockInputs, { height: undefined })).toThrow(TypeError);
	for (const height of [NaN, Infinity, -Infinity]) {
		expect(() => resolveParams(blockInputs, { height })).toThrow(RangeError);
	}
	const overrides = { width: 2, other: 3 };
	expect(() => resolveParams(blockInputs, overrides)).toThrow(TypeError);
});

test('rejects invalid field metadata and defaults', () => {
	const { height } = blockInputs;
	for (const invalid of [
		{ ...height, step: 0 },
		{ ...height, max: Infinity },
		{ ...height, default: 0 }
	]) {
		expect(() => defineParams({ height: invalid })).toThrow(RangeError);
	}
});

test.each([
	{ name: 'default', fallback: 0.5, input: {}, expected: 0.5 },
	{ name: 'off-step default', fallback: 0.3, input: {}, expected: 0.3 },
	{ name: 'min', fallback: 0.3, input: { width: 0 }, expected: 0 },
	{ name: 'max', fallback: 0.3, input: { width: 1 }, expected: 1 },
	{ name: 'negative zero', fallback: 0.3, input: { width: -0 }, expected: 0 }
])('resolving $name again preserves the value', ({ fallback, input, expected }) => {
	const schema = defineParams({
		width: { label: 'Width', unit: 'm', default: fallback, min: 0, max: 1, step: 0.5 }
	});
	const resolved = resolveParams(schema, input);
	expect(resolved.width).toBe(expected);
	expect(resolveParams(schema, resolved)).toEqual(resolved);
});

const mixed = defineInput({
	width: { label: 'Width', unit: 'm', min: 1.25, max: 3, step: 0.5, default: 1.25 },
	guides: { kind: 'boolean', label: 'Show guides', default: true },
	view: defineChoice({
		label: 'Drawing view',
		default: 'plan',
		options: [
			{ value: 'plan', label: 'Plan' },
			{ value: '1', label: 'Named section' },
			{ value: 1, label: 'Section one' }
		]
	})
});

test('resolves mixed defaults and snap steps and replays normalized inputs', () => {
	expect(resolveInput(mixed)).toEqual({ width: 1.25, guides: true, view: 'plan' });
	expect(resolveInput(mixed, { width: -2 }).width).toBe(1.25);
	expect(resolveInput(mixed, { width: 4 }).width).toBe(3);
	const resolved = resolveInput(mixed, { width: 1.51, guides: 'false', view: 1 });
	expect(resolved).toEqual({ width: 1.75, guides: false, view: 1 });
	expect(resolveInput(mixed, resolved)).toEqual(resolved);
	expect(() => resolveInput(mixed, { width: '2' })).toThrow(TypeError);
	expect(() => resolveInput(mixed, { width: Infinity })).toThrow(RangeError);
	const overrides = { guides: false, other: 2 };
	expect(() => resolveInput(mixed, overrides)).toThrow(TypeError);
});

test('normalizes booleans explicitly and takes defaults for unrecognized values', () => {
	for (const guides of [false, 0, '0', 'false']) {
		expect(resolveInput(mixed, { guides }).guides).toBe(false);
	}
	const disabled = defineInput({ guides: { ...mixed.guides, default: false } });
	for (const guides of [true, 1, '1', 'true']) {
		expect(resolveInput(disabled, { guides }).guides).toBe(true);
	}
	for (const guides of [undefined, null, [], {}, 'off', 'TRUE', 2]) {
		expect(resolveInput(mixed, { guides }).guides).toBe(true);
		expect(resolveInput(disabled, { guides }).guides).toBe(false);
	}
});

test('retains the choice literal union and matches number and string values exactly', () => {
	const values = resolveInput(mixed, { view: '1' });
	expectTypeOf(values.view).toEqualTypeOf<'plan' | '1' | 1>();
	expect(values.view).toBe('1');
	expect(resolveInput(mixed, { view: 1 }).view).toBe(1);
	for (const view of [undefined, null, true, 'unknown', 2]) {
		expect(resolveInput(mixed, { view }).view).toBe('plan');
	}
});

test('defineChoice accepts explicit option types and reserves visibility for mixed schemas', () => {
	const options = [
		{ value: 'a', label: 'A' },
		{ value: 'b', label: 'B' }
	] as const;
	const field = { label: 'Mode', default: 'a', options } as const;
	const choice = defineChoice<typeof options>(field);
	expectTypeOf(choice.default).toEqualTypeOf<'a' | 'b'>();
	expect(choice.default).toBe('a');

	expect(() =>
		// @ts-expect-error Visibility belongs to defineInput.
		defineChoice<typeof options>({ ...field, visibleWhen: { key: 'mode', equals: 1 } })
	).toThrow('only supports visibleWhen in defineInput');
	expect(() =>
		// @ts-expect-error Explicit option types also reject an undefined visibleWhen key.
		defineChoice<typeof options>({ ...field, visibleWhen: undefined })
	).toThrow('only supports visibleWhen in defineInput');
});

test('detaches choice options and rejects invalid mixed metadata', () => {
	const options = [{ value: 1, label: 'One' }];
	const choice = defineChoice({ label: 'Section', default: 1, options });
	options[0].label = 'Changed';
	options.push({ value: 2, label: 'Two' });
	expect(choice.options).toEqual([{ value: 1, label: 'One' }]);
	expect(Object.isFrozen(choice.options)).toBe(true);
	expect(Object.isFrozen(choice.options[0])).toBe(true);
	expect(() => defineChoice({ label: 'Section', default: 3, options })).toThrow(RangeError);
	expect(() =>
		defineChoice({ label: 'Section', default: 1, options: [options[0], options[0]] })
	).toThrow(RangeError);
	expect(() =>
		defineChoice({
			label: 'Section',
			default: Infinity,
			options: [{ value: Infinity, label: 'Infinity' }]
		})
	).toThrow(TypeError);
	const raw = { ...mixed, guides: { ...mixed.guides, default: 1 } };
	// @ts-expect-error Exercise invalid metadata from a caller outside the typed API.
	expect(() => defineInput(raw)).toThrow(TypeError);
});

test('keeps ParameterSchema numeric-only and reproduces legacy numeric results', () => {
	expectTypeOf<ParameterSchema[string]['default']>().toEqualTypeOf<number>();
	const numeric = defineInput(blockInputs);
	for (const overrides of [
		{},
		{ height: 40, width: 8.26, complexity: 0.523 },
		{ height: -4, width: -1, complexity: -0.1 },
		{ height: 2.49, width: 5.32 }
	]) {
		const resolved = resolveParams(blockInputs, overrides);
		expect(Object.keys(resolveInput(numeric, overrides))).toEqual(Object.keys(resolved));
		expect(resolveInput(numeric, overrides)).toEqual(resolved);
		expect(resolveParams(blockInputs, resolved)).toEqual(resolved);
	}
});

test('detaches visibility conditions and resolves every field regardless of visibility', () => {
	const equals = { key: 'guides', equals: true };
	const oneOf = { key: 'missing', oneOf: ['plan', 1, false] };
	const schema = defineInput({
		width: { ...mixed.width, visibleWhen: equals },
		guides: mixed.guides,
		view: { ...mixed.view, visibleWhen: oneOf }
	});

	equals.equals = false;
	oneOf.key = 'guides';
	oneOf.oneOf[0] = 'section';
	expect(schema.width.visibleWhen).toEqual({ key: 'guides', equals: true });
	expect(schema.view.visibleWhen).toEqual({ key: 'missing', oneOf: ['plan', 1, false] });
	expect(Object.isFrozen(schema.width.visibleWhen)).toBe(true);
	expect(Object.isFrozen(schema.view.visibleWhen)).toBe(true);
	expect(Object.isFrozen(schema.view.visibleWhen.oneOf)).toBe(true);
	expectTypeOf(schema.view.visibleWhen.oneOf).toEqualTypeOf<
		readonly (string | number | boolean)[]
	>();
	// @ts-expect-error Defined visibility condition properties are readonly.
	const mutateEquals = () => (schema.width.visibleWhen.equals = false);
	// @ts-expect-error Defined visibility oneOf lists are deeply readonly.
	const mutateOneOf = () => schema.view.visibleWhen.oneOf.push('other');
	expect(mutateEquals).toThrow(TypeError);
	expect(mutateOneOf).toThrow(TypeError);

	expect(resolveInput(schema)).toEqual({ width: 1.25, guides: true, view: 'plan' });
	const resolved = resolveInput(schema, { guides: false, width: 1.51, view: 1 });
	expect(resolved).toEqual({ width: 1.75, guides: false, view: 1 });
	expect(resolveInput(schema, { guides: false, width: 4 }).width).toBe(3);
});

test('rejects malformed visibility conditions', () => {
	const invalidConditions: unknown[] = [
		undefined,
		Object.create({ key: 'guides', equals: true }),
		{ key: '', equals: true },
		{ key: 1, equals: true },
		{ key: 'guides' },
		{ key: 'guides', equals: true, oneOf: [true] },
		{ key: 'guides', oneOf: [] },
		{ key: 'guides', equals: true, extra: true },
		{ key: 'guides', equals: NaN },
		{ key: 'guides', oneOf: [Infinity] },
		{ key: 'guides', oneOf: Array(1) }
	];
	for (const visibleWhen of invalidConditions) {
		const raw = { guides: { ...mixed.guides, visibleWhen } };
		// @ts-expect-error Deliberately pass untrusted metadata to exercise runtime validation.
		expect(() => defineInput(raw)).toThrow('inputs.guides.visibleWhen');
	}
});

test('rejects visibility on legacy parameter and choice definitions', () => {
	const visibleWhen = { key: 'guides', equals: true };
	const width = { ...mixed.width, visibleWhen };
	const view = { ...mixed.view, visibleWhen };
	const widthUndefined = { ...mixed.width, visibleWhen: undefined };
	const viewUndefined = { ...mixed.view, visibleWhen: undefined };
	// @ts-expect-error defineParams excludes visibility even on an already typed object.
	expect(() => defineParams({ width })).toThrow('only supports visibleWhen in defineInput');
	// @ts-expect-error defineChoice excludes visibility even on an already typed object.
	expect(() => defineChoice(view)).toThrow('only supports visibleWhen in defineInput');
	// @ts-expect-error defineParams rejects an explicit undefined visibleWhen key.
	expect(() => defineParams({ width: widthUndefined })).toThrow(
		'only supports visibleWhen in defineInput'
	);
	// @ts-expect-error defineChoice rejects an explicit undefined visibleWhen key.
	expect(() => defineChoice(viewUndefined)).toThrow('only supports visibleWhen in defineInput');
});
