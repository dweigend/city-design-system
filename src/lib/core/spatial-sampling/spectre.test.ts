import { describe, expect, test } from 'bun:test';
import { distance, isSimpleRing, measurePolygon } from '../geometry';
import { createSpectreTiling, type SpectreEdge } from './index';

describe('createSpectreTiling', () => {
	test('covers a translated rectangle with congruent, positive-orientation tiles and exact shared curves', () => {
		const bounds = { min: [21, -32], max: [42, -16] } as const;
		const scale = 1.25;
		const tiles = createSpectreTiling(bounds, scale);
		expect(tiles).toEqual(createSpectreTiling(bounds, scale));
		const openEdges = new Map<string, SpectreEdge>();
		let paired = 0;
		const { vertices: template, rotation: reference, translation: origin } = tiles[0];
		for (const { vertices, translation, rotation, edges } of tiles) {
			expect(isSimpleRing(vertices) && measurePolygon(vertices).area > 0).toBe(true);
			const c = Math.cos(rotation - reference);
			const s = Math.sin(rotation - reference);
			for (const [i, edge] of edges.entries()) {
				const u = template[i][0] - origin[0];
				const v = template[i][1] - origin[1];
				expect(edge.start[0]).toBeCloseTo(translation[0] + c * u - s * v, 10);
				expect(edge.start[1]).toBeCloseTo(translation[1] + s * u + c * v, 10);
				expect(distance(edge.start, edge.end)).toBeCloseTo(scale, 10);
				const key = edge.start.join(',') + '/' + edge.end.join(',');
				const reverse = edge.end.join(',') + '/' + edge.start.join(',');
				const other = openEdges.get(reverse);
				if (other) {
					expect(edge.controlA).toEqual(other.controlB);
					expect(edge.controlB).toEqual(other.controlA);
					openEdges.delete(reverse);
					paired++;
				} else {
					openEdges.set(key, edge);
				}
			}
		}
		expect(paired).toBeGreaterThan(tiles.length);
	});

	test('rejects scale, bounds and insufficient substitution depth explicitly', () => {
		const bounds = { min: [0, 0], max: [20, 20] } as const;
		expect(() => createSpectreTiling(bounds, 1, { maxDepth: 0 })).toThrow(/cannot cover/);
		expect(() => createSpectreTiling(bounds, 0)).toThrow(/scale/);
		expect(() => createSpectreTiling({ min: bounds.max, max: bounds.min }, 1)).toThrow(/bounds/);
	});
});
