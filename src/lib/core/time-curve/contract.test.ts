import { expect, test } from 'bun:test';
import { defineCurve, measureCurve, readCurve, readEase, readPhase, type CurveKey } from './index';
import { example } from './example';

test('wraps time into one lap, forward, backward and shifted', () => {
	expect(readPhase(7.5, 2)).toBe(0.75);
	expect(readPhase(-0.5, 2)).toBe(0.75);
	expect(readPhase(6, 2)).toBe(0);
	expect(readPhase(1, 4, 0.5)).toBe(0.75);
	expect(() => readPhase(1, 0)).toThrow('invalid-period');
	expect(() => readPhase(Infinity, 2)).toThrow('non-finite-phase');
});

test('reads the basin at its keys, across a hold and over the lap seam', () => {
	const { levels, basin } = example();
	// Full at 3 s, still full at 6 s, half drained at 9 s, empty again as the lap closes.
	expect(levels).toEqual([0, 1, 1, 0.5, 0]);
	// The held span stays at the previous level until its key.
	expect(readCurve(basin, 0.49)).toBe(1);
	// The seam eases from the last key at 0.75 down to the first key at the next lap.
	expect(readCurve(basin, 0.875)).toBe(0.25);
	expect(readCurve(basin, 1.875)).toBe(readCurve(basin, 0.875));
	expect(measureCurve(basin)).toEqual({ min: 0, max: 1 });
});

test('an open curve holds its end values and a closed one-key curve is constant', () => {
	const rise = defineCurve(
		[
			{ at: 0.25, value: 2 },
			{ at: 0.75, value: 6, ease: 'linear' }
		],
		{ closed: false }
	);
	expect([-1, 0, 0.25, 0.5, 0.75, 1, 3].map((phase) => readCurve(rise, phase))).toEqual([
		2, 2, 2, 4, 6, 6, 6
	]);
	const level = defineCurve([{ at: 0.4, value: 3 }]);
	expect([0, 0.4, 0.9].map((phase) => readCurve(level, phase))).toEqual([3, 3, 3]);
});

test('easings start at zero, meet in the middle where symmetric and never overshoot', () => {
	expect(readEase('smooth', 0.5)).toBe(0.5);
	expect(readEase('in', 0.5)).toBe(0.25);
	expect(readEase('out', 0.5)).toBe(0.75);
	expect(readEase('hold', 0.99)).toBe(0);
	for (const ease of ['linear', 'smooth', 'in', 'out'] as const) {
		expect(readEase(ease, 0)).toBe(0);
		expect(readEase(ease, 1)).toBe(1);
		expect(readEase(ease, 2)).toBe(1);
		expect(readEase(ease, -1)).toBe(0);
	}
});

test('rejects malformed keys and returns a curve detached from its input', () => {
	expect(() => defineCurve([])).toThrow(TypeError);
	expect(() => defineCurve([{ at: 1.2, value: 0 }])).toThrow('key-outside-lap');
	expect(() =>
		defineCurve([
			{ at: 0.5, value: 0 },
			{ at: 0.5, value: 1 }
		])
	).toThrow('unordered-keys');
	expect(() => defineCurve([{ at: 0, value: NaN }])).toThrow('non-finite-value');
	expect(() => defineCurve([{ at: 0, value: 0, ease: 'bounce' as never }])).toThrow('unknown-ease');
	const keys: CurveKey[] = [{ at: 0, value: 1 }];
	const curve = defineCurve(keys);
	keys[0] = { at: 0, value: 9 };
	expect(readCurve(curve, 0)).toBe(1);
	expect(Object.isFrozen(curve.keys)).toBe(true);
	expect(() => readCurve(curve, NaN)).toThrow('non-finite-phase');
});
