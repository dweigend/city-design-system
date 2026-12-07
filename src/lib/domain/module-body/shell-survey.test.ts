import { expect, test } from 'bun:test';
import { crossProduct, displacement, dotProduct, type Vec3 } from '../../core/geometry';
import { PlaceableObject } from '../../core/object';
import { canopySurvey, frontageSurvey } from './example';
import { createBandShell, createTensileSail } from './index';

test('passes through the surveyed grips with consistently outward-wound triangles', () => {
	const patch = createTensileSail({ ...canopySurvey, subdivisions: 4 });
	const [body, cuffs] = patch.parts;
	expect(body.slot).toBe('membrane');
	expect(cuffs.slot).toBe('envelope-clip');
	const { shape } = body;
	if (shape.kind !== 'mesh') throw new Error('Expected indexed membrane');
	const vertex = (i: number): Vec3 => [
		shape.positions[3 * i],
		shape.positions[3 * i + 1],
		shape.positions[3 * i + 2]
	];
	expect(shape.positions).toHaveLength(25 * 3);
	expect(shape.indices).toHaveLength(32 * 3);
	expect([0, 4, 24, 20, 2, 22].map(vertex)).toEqual(patch.anchors.map(({ position }) => position));
	for (let i = 0; i < shape.indices.length; i += 3) {
		const [a, b, c] = shape.indices.slice(i, i + 3).map(vertex);
		expect(
			dotProduct(crossProduct(displacement(a, b), displacement(a, c)), [0, 0, 1])
		).toBeGreaterThan(0);
	}
	expect(vertex(12)[2]).toBeLessThan(8);
});

test('higher normalized tension lifts the interior while holding survey anchors fixed', () => {
	const loose = createTensileSail({ ...canopySurvey, subdivisions: 4, tensionRatio: 0.1 });
	const tight = createTensileSail({ ...canopySurvey, subdivisions: 4, tensionRatio: 1 });
	const sagged = loose.parts[0].shape;
	const taut = tight.parts[0].shape;
	if (sagged.kind !== 'mesh' || taut.kind !== 'mesh') throw new Error('Expected indexed membrane');
	expect(taut.positions[38]).toBeGreaterThan(sagged.positions[38]);
	expect(loose.anchors).toEqual(tight.anchors);
	expect(loose.parts[1]).toEqual(tight.parts[1]);
});

test('validates each result as a frozen, detached and color-free object', () => {
	const position: [number, number, number] = [...canopySurvey.corners[0].position];
	const patch = createTensileSail({
		...canopySurvey,
		corners: [
			{ id: 'south-west', position },
			canopySurvey.corners[1],
			canopySurvey.corners[2],
			canopySurvey.corners[3]
		]
	});
	position[2] = 20;
	expect(patch.anchors[0].position).toEqual(canopySurvey.corners[0].position);
	for (const object of [patch, createBandShell(frontageSurvey)]) {
		expect(PlaceableObject.isValidated(object)).toBe(true);
		expect(Object.isFrozen(object.parts[0].shape)).toBe(true);
		expect(Object.isFrozen(object.anchors[0].position)).toBe(true);
		expect(JSON.stringify(object)).not.toMatch(/"(?:color|material|finish)"|#[a-f\d]{3,8}\b/i);
	}
});

test('rejects invalid canopy surveys and membrane settings with RangeError', () => {
	const [southWest, southEast, northEast, northWest] = canopySurvey.corners;
	const patch = { id: 'invalid', corners: [southWest, southEast, northEast, northWest] as const };
	for (const override of [
		{ subdivisions: 0 },
		{ subdivisions: 129 },
		{ sagRatio: NaN },
		{ sagRatio: -0.1 },
		{ tensionRatio: 0 },
		{ tensionRatio: 1.1 },
		{
			corners: [
				southWest,
				northEast,
				{ ...southEast, position: [10, -4, 10] as const },
				{ ...northWest, position: [-10, 4, 10] as const }
			] as const
		},
		{
			corners: [
				southWest,
				southEast,
				{ ...northEast, position: southEast.position },
				northWest
			] as const
		},
		{
			corners: [
				southWest,
				southEast,
				{ ...northEast, position: [Infinity, 4, 10] as const },
				northWest
			] as const
		}
	])
		expect(() => createTensileSail({ ...patch, ...override })).toThrow(RangeError);
	expect(() => createTensileSail({ ...canopySurvey, subdivisions: 3 })).toThrow(RangeError);
	expect(() =>
		createTensileSail({
			...patch,
			edgeGrips: [{ id: 'edge', position: [1, -4, 8] }, undefined, undefined, undefined]
		})
	).toThrow(RangeError);
});
