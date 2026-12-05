import { expect, test } from 'bun:test';
import { spatialLatticeConfig } from '../../../config/spatial-lattice';
import { buildBoxPolyhedron, clipPolyhedron, type Plane } from './spatial-polyhedron';

test('bounds culling preserves every vertex and loop after successive cuts', () => {
	const extent = { min: [0, 0, 0], max: [1, 1, 1] } as const;
	const faces = buildBoxPolyhedron(extent.min, extent.max);
	const epsilon = spatialLatticeConfig.intersectionTolerance;
	const planes: Plane[] = [
		{ origin: [1 - epsilon, 0, 0], normal: [1, 0, 0] },
		{ origin: [0.5, 0, 0], normal: [1, 0, 0] },
		{ origin: [0, 0.6, 0], normal: [0, 1, 0] },
		{ origin: [0, 0, 0], normal: [0, 0, -1] },
		{ origin: [2, 0, 0], normal: [-1, 0, 0] }
	];
	let bounded = faces;
	let reference = faces;
	for (const plane of planes) {
		bounded = clipPolyhedron(bounded, plane, extent);
		reference = clipPolyhedron(reference, plane);
		expect(bounded).toStrictEqual(reference);
	}
});
