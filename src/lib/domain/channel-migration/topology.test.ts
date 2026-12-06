import { expect, test } from 'bun:test';
import { isSegmentIntersection, type Vec2 } from '../../core/geometry';
import { readChannel, readChannelSteps, runChannelMigration } from './index';

function checkSimple(xy: ArrayLike<number>) {
	const point = (i: number): Vec2 => [xy[2 * i], xy[2 * i + 1]];
	const count = xy.length / 2;
	for (let i = 0; i + 1 < count; i++) {
		for (let j = i + 2; j + 1 < count; j++) {
			expect(isSegmentIntersection(point(i), point(i + 1), point(j), point(j + 1))).toBe(false);
		}
	}
}

test('segment crossings cut even when the neck vertices are farther apart than one width', () => {
	const history = runChannelMigration({
		xy: [20, 60, 50, 170, 190, 0, 140, 70, 130, 280, 290, 270],
		width: 10,
		depth: 2,
		rate: 30,
		spacing: 100,
		startYear: 0,
		endYear: 10,
		keyIntervalYears: 10
	});
	expect(history.cutoffs.map(({ year, neck }) => ({ year, neck }))).toEqual([
		{ year: 5, neck: [2, 4] }
	]);
	readChannelSteps(history, ({ nodesMm }) => checkSimple(nodesMm));
	for (let hundredths = 0; hundredths <= 1000; hundredths++) {
		checkSimple(readChannel(history, hundredths / 100).xy);
	}
});

test('the exact decimal cutoff year reads the shortened active course', () => {
	const history = runChannelMigration({
		xy: [20, 60, 50, 170, 190, 0, 140, 70, 130, 280, 290, 270],
		width: 10,
		depth: 2,
		rate: 750,
		spacing: 100,
		startYear: 1.1,
		endYear: 1.6,
		stepYears: 0.1,
		keyIntervalYears: 1
	});
	const [cutoff] = history.cutoffs;
	expect(cutoff.year).toBe(1.3);
	const before = readChannel(history, cutoff.year - Number.EPSILON);
	expect(before.xy.length / 2).toBe(9);
	expect(before.oxbows).toHaveLength(0);
	const at = readChannel(history, cutoff.year);
	expect(at.xy.length / 2).toBe(8);
	expect(at.oxbows).toEqual([cutoff]);
});
