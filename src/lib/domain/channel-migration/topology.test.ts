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
