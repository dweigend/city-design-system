import { expect, test } from 'bun:test';
import { example } from './example';
import {
	createFocusResolver,
	displayLevels,
	FocusPolicyError,
	readDistanceDetail,
	readDisplayPresentation,
	readSurfaceLevel
} from './index';

test('a composition supplies its own vocabulary and rows', () => {
	const preset = example();
	expect(preset.offerFocus(['subject', 'backdrop'])).toEqual(['all', 'detail']);
	expect(preset.offerFocus(['subject'])).toEqual(['all']);
	expect(preset.readFocusLevel('detail', 'backdrop')).toBe('hidden');
	expect(() => preset.offerFocus(['foreign'])).toThrow(FocusPolicyError);
	expect(() => preset.readFocusLevel('all', 'foreign')).toThrow(FocusPolicyError);
});

test('full focus loses detail as horizontal framing widens past the inclusive cutoffs', () => {
	expect([12, 36, 36.01, 100, 100.01, 500].map((span) => readDistanceDetail(span, 'full'))).toEqual(
		['near', 'near', 'mid', 'mid', 'far', 'far']
	);
});

test('distance demotes salience-granted detail without promoting plain or coarser levels', () => {
	const spans = [12, 60, 140] as const;
	expect(spans.map((span) => readDistanceDetail(span, 'full', 'near'))).toEqual([
		'near',
		'mid',
		'far'
	]);
	expect(spans.map((span) => readDistanceDetail(span, 'full', 'mid'))).toEqual([
		'mid',
		'mid',
		'far'
	]);
	expect(spans.map((span) => readDistanceDetail(span, 'full', 'far'))).toEqual([
		'far',
		'far',
		'far'
	]);
	expect(spans.map((span) => readDistanceDetail(span, 'full', 'plain'))).toEqual([
		'plain',
		'plain',
		'plain'
	]);
	expect(() => readDistanceDetail(12, 'full', 'invalid' as never)).toThrow(RangeError);
	expect(() => readDistanceDetail(12, 'silhouette', 'invalid' as never)).toThrow(RangeError);
	expect(() => readDistanceDetail(12, 'hidden', 'invalid' as never)).toThrow(RangeError);
});

test('distance never promotes unfocused stock, replaces pencil or reveals hidden context', () => {
	for (const span of [10, 250]) {
		expect(readDistanceDetail(span)).toBe('plain');
		expect(readDistanceDetail(span, 'silhouette')).toBe('plain');
		expect(readDistanceDetail(span, 'transparent')).toBe('plain');
		expect(readDistanceDetail(span, 'pencil')).toBe('pencil');
		expect(readDistanceDetail(span, 'hidden')).toBeUndefined();
	}
	for (const span of [0, -1, Infinity, NaN])
		expect(() => readDistanceDetail(span)).toThrow(RangeError);
	expect(() => readDistanceDetail(10, 'unknown' as never)).toThrow(RangeError);
});

test('construction reports missing rows and incomplete choice coverage', () => {
	expect(() =>
		createFocusResolver({ all: { label: 'All', subject: [] } }, {}, ['foreign'])
	).toThrow('Missing focus row for "foreign"');
	expect(() => createFocusResolver({ all: { label: 'All', subject: ['foreign'] } }, {})).toThrow(
		FocusPolicyError
	);
	expect(() =>
		createFocusResolver({ all: { label: 'All', subject: [] } }, { incomplete: {} } as never)
	).toThrow(FocusPolicyError);
});

test('all display levels map to material detail independently of the preset', () => {
	expect(displayLevels.map(readSurfaceLevel)).toEqual(['near', 'far', 'far', 'pencil', undefined]);
	const preset = example();
	expect(readSurfaceLevel(preset.readFocusLevel('detail', 'subject'))).toBe('near');
	expect(readSurfaceLevel(preset.readFocusLevel('detail', 'backdrop'))).toBeUndefined();
	expect(() => readSurfaceLevel('unknown' as never)).toThrow(RangeError);
});

test('resolves each display level to a unique detail and treatment', () => {
	const presentations = displayLevels.map(readDisplayPresentation);
	expect(presentations).toEqual([
		{ detail: 'full', treatment: 'solid', visible: true },
		{ detail: 'plain', treatment: 'solid', visible: true },
		{ detail: 'plain', treatment: 'ghost', visible: true },
		{ detail: 'flat', treatment: 'pencil', visible: true },
		{ detail: 'plain', treatment: 'wire', visible: false }
	]);
	expect(presentations.every(Object.isFrozen)).toBe(true);
	expect(() => readDisplayPresentation('invalid' as never)).toThrow(RangeError);
});
