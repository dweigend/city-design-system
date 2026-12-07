import { expect, test } from 'bun:test';
import { crossProduct, displacement, dotProduct, length, type Vec3 } from '../../core/geometry';
import type { MeshShape } from '../../core/mesh';
import { canopySurvey, frontageSurvey } from './example';
import { createBandShell } from './index';

type Triangle = readonly [Vec3, Vec3, Vec3];

function trianglesOf(shape: MeshShape): Triangle[] {
	const vertex = (i: number): Vec3 => [
		shape.positions[3 * i],
		shape.positions[3 * i + 1],
		shape.positions[3 * i + 2]
	];
	const tris: Triangle[] = [];
	for (let i = 0; i < shape.indices.length; i += 3) {
		tris.push([
			vertex(shape.indices[i]),
			vertex(shape.indices[i + 1]),
			vertex(shape.indices[i + 2])
		]);
	}
	return tris;
}

function samePoint(a: Vec3, b: Vec3) {
	return length(displacement(a, b)) < 1e-9;
}

function sharesVertex(a: Triangle, b: Triangle) {
	return a.some((p) => b.some((q) => samePoint(p, q)));
}

function segmentPiercesTriangle(start: Vec3, end: Vec3, [origin, second, third]: Triangle) {
	const direction = displacement(start, end);
	const firstEdge = displacement(origin, second);
	const secondEdge = displacement(origin, third);
	const directionCross = crossProduct(direction, secondEdge);
	const determinant = dotProduct(firstEdge, directionCross);
	if (Math.abs(determinant) < 1e-12) return false;
	const inverse = 1 / determinant;
	const offset = displacement(origin, start);
	const firstWeight = inverse * dotProduct(offset, directionCross);
	if (firstWeight < -1e-9 || firstWeight > 1 + 1e-9) return false;
	const offsetCross = crossProduct(offset, firstEdge);
	const secondWeight = inverse * dotProduct(direction, offsetCross);
	if (secondWeight < -1e-9 || firstWeight + secondWeight > 1 + 1e-9) return false;
	const fraction = inverse * dotProduct(secondEdge, offsetCross);
	return fraction > 1e-9 && fraction < 1 - 1e-9;
}

function assertCleanSurface(shape: MeshShape) {
	const tris = trianglesOf(shape);
	const keys = new Set<string>();
	for (const tri of tris) {
		expect(
			length(crossProduct(displacement(tri[0], tri[1]), displacement(tri[0], tri[2])))
		).toBeGreaterThan(0);
		const key = tri
			.map((vertex) => vertex.map((coordinate) => Math.round(coordinate * 1e6)).join(','))
			.sort()
			.join('|');
		expect(keys.has(key)).toBe(false);
		keys.add(key);
	}
	for (let firstIndex = 0; firstIndex < tris.length; firstIndex++) {
		for (let secondIndex = firstIndex + 1; secondIndex < tris.length; secondIndex++) {
			if (sharesVertex(tris[firstIndex], tris[secondIndex])) continue;
			const firstTriangle = tris[firstIndex];
			const secondTriangle = tris[secondIndex];
			const firstEdges: readonly (readonly [Vec3, Vec3])[] = [
				[firstTriangle[0], firstTriangle[1]],
				[firstTriangle[1], firstTriangle[2]],
				[firstTriangle[2], firstTriangle[0]]
			];
			const secondEdges: readonly (readonly [Vec3, Vec3])[] = [
				[secondTriangle[0], secondTriangle[1]],
				[secondTriangle[1], secondTriangle[2]],
				[secondTriangle[2], secondTriangle[0]]
			];
			expect(
				firstEdges.some(([start, end]) => segmentPiercesTriangle(start, end, secondTriangle))
			).toBe(false);
			expect(
				secondEdges.some(([start, end]) => segmentPiercesTriangle(start, end, firstTriangle))
			).toBe(false);
		}
	}
}

test('spans three frontage bays and leaves the vertical reveals open at the clips', () => {
	const bands = createBandShell(frontageSurvey);
	expect(bands.slots).toEqual(['envelope-band', 'envelope-clip']);
	expect(bands.anchors).toHaveLength(18);
	expect(new Set(bands.anchors.map(({ name }) => name)).size).toBe(18);
	expect(bands.anchors[0]).toMatchObject({ position: [-10, -4, 2.5], normal: [0, -1, 0] });
	expect(bands.anchors.at(-1)?.normal[0]).toBeGreaterThan(0);
	for (const { shape } of bands.parts) {
		if (shape.kind !== 'mesh') throw new Error('Expected indexed bands');
		const heights = shape.positions.filter((_, i) => i % 3 === 2);
		expect(heights.some((z) => z > 2.95 && z < 3.3)).toBe(false);
		expect(heights.some((z) => z > 4.2 && z < 4.55)).toBe(false);
	}
	expect(bands).toEqual(createBandShell(frontageSurvey));
});

test('joins straight and right-angle bays without internal caps or intersecting surfaces', () => {
	const straight = createBandShell({
		id: 'straight',
		grips: [
			{ id: 'a', position: [0, 0, 1] },
			{ id: 'b', position: [2, 0, 1] },
			{ id: 'c', position: [4, 0, 1] }
		],
		bandCount: 1,
		bandHeightM: 0.4,
		pitchM: 1
	});
	const rightAngle = createBandShell({
		id: 'corner',
		grips: [
			{ id: 'a', position: [0, 0, 1] },
			{ id: 'b', position: [2, 0, 1] },
			{ id: 'c', position: [2, 2, 1] }
		],
		bandCount: 1,
		bandHeightM: 0.4,
		pitchM: 1
	});
	for (const object of [straight, rightAngle]) {
		const [bandPart, clipPart] = object.parts;
		if (bandPart.shape.kind !== 'mesh' || clipPart.shape.kind !== 'mesh')
			throw new Error('Expected indexed meshes');
		// One continuous 3-ring ribbon: 2 end caps + 2 segments × 4 quads = 20 triangles (no internal cap).
		expect(bandPart.shape.indices).toHaveLength(20 * 3);
		// Start cuff (12 tris) + joined interior cuff (20 tris) + end cuff (12 tris) = 44 triangles.
		expect(clipPart.shape.indices).toHaveLength(44 * 3);
		assertCleanSurface(bandPart.shape);
		assertCleanSurface(clipPart.shape);
	}
	const straightBand = straight.parts[0].shape;
	if (straightBand.kind !== 'mesh') throw new Error('Expected indexed band');
	// Verify no triangle lies entirely on the interior joint plane x = 2.
	const internalCapCount = trianglesOf(straightBand).filter((tri) =>
		tri.every(([x]) => Math.abs(x - 2) < 1e-9)
	).length;
	expect(internalCapCount).toBe(0);
});

test('rejects invalid frontage surveys and course dimensions with RangeError', () => {
	const [southWest, southEast, northEast, northWest] = canopySurvey.corners;
	const bands = {
		id: 'facade',
		grips: [southWest, southEast],
		bandCount: 2,
		bandHeightM: 0.5,
		pitchM: 1
	};
	for (const override of [
		{ bandCount: 0 },
		{ bandCount: 2.5 },
		{ bandCount: Number.MAX_SAFE_INTEGER },
		{ pitchM: Infinity },
		{ pitchM: 0.5 },
		{ grips: [southWest, { ...southEast, position: southWest.position }] },
		{ grips: [southWest, northEast, southEast, northWest] },
		{
			grips: [
				{ id: 'a', position: [0, 0, 2] as const },
				{ id: 'b', position: [6, 0, 2] as const },
				{ id: 'c', position: [3, 0, 2] as const }
			]
		},
		{
			grips: [
				{ id: 'a', position: [0, 0, 1] as const },
				{ id: 'b', position: [2, 0, 1] as const }
			],
			bandCount: 1,
			bandHeightM: 1e-18,
			pitchM: 2
		},
		{ grips: [southWest, { ...southEast, id: southWest.id }] }
	])
		expect(() => createBandShell({ ...bands, ...override })).toThrow(RangeError);
});
