import { describe, expect, test } from 'bun:test';
import {
	clipPolylineToSquare,
	createUniformPolyline,
	encodeMillimeters,
	polylineLength,
	readPolylineBend,
	sinuosity
} from './index';
import { polylineExample } from './example';

test('measures the straight reach independently of clipping and leaves its input unchanged', () => {
	const line = [-4, -2, 4, 2];
	const reach = polylineExample();
	expect(reach?.xy).toEqual(new Float64Array([-1, -0.5, 1, 0.5]));
	expect(reach?.borderHits).toBe(2);
	expect(polylineLength(line)).toBe(Math.hypot(8, 4));
	expect(sinuosity(line)).toBe(1);
	expect(clipPolylineToSquare([2, 2, 3, 3], 2)).toBeNull();
	expect(line).toEqual([-4, -2, 4, 2]);
});

describe('forecast polyline arithmetic', () => {
	test('resampling keeps exact endpoints and regular arc spacing', () => {
		const xy = createUniformPolyline([0.25, 0, 3.25, 0, 3.25, 3], 2);
		expect(Array.from(xy)).toEqual([0.25, 0, 2.25, 0, 3.25, 1, 3.25, 3]);
	});

	test('reads signed curvature on a circle and quantizes half ties upward', () => {
		const radius = 4;
		const circle = [radius, 0, 0, radius, -radius, 0];
		expect(readPolylineBend(circle, 2).curvature).toBeCloseTo(1 / radius, 12);
		expect(readPolylineBend([-radius, 0, 0, radius, radius, 0], 2).curvature).toBeCloseTo(
			-1 / radius,
			12
		);
		expect(encodeMillimeters(-0.0005)).toBe(0);
		expect(encodeMillimeters(0.0005)).toBe(1);
		expect(() => encodeMillimeters(Infinity)).toThrow('invalid-height-m');
	});
});
