import { expect, test } from 'bun:test';
import { measurePolygon } from '../../core/geometry';
import { buildBodies, wing } from './body-test-fixture';
import { createTypologyPart } from './index';

test.each(['box', 'round', 'chamfer', 'capsule', 'pod', 'ribbon', 'basement'] as const)(
	'mass %s builds finite physical surfaces',
	(type) => {
		const result = buildBodies([
			createTypologyPart('mass', {
				type,
				role: 'base',
				width: 6,
				depth: 4,
				stories: 1
			})
		]);
		expect(result.parts[0]?.status).toBe('applied');
		const placed = result.geometry.bodies[0];
		expect(placed?.footprintM.length).toBeGreaterThanOrEqual(4);
		expect(placed?.polygonalFaces.flat(2).every(Number.isFinite)).toBe(true);
		if (type === 'basement')
			expect(placed?.bounds).toEqual({ min: [-3, -2, -3.5], max: [3, 2, 0] });
	}
);

test('top and bottom placements share the host plane and identify the support', () => {
	const result = buildBodies([
		createTypologyPart('mass', { type: 'box', role: 'base', width: 4, elevationM: 4 }),
		createTypologyPart('mass', { type: 'box', role: 'crown', width: 2, on: 'base-1' }),
		createTypologyPart('mass', { type: 'box', role: 'annex', width: 2, on: 'base-1.bottom' })
	]);
	expect(result.parts.map(({ status }) => status)).toEqual(['applied', 'applied', 'applied']);
	expect(result.geometry.bodies[1]?.bounds).toEqual({ min: [-1, -1, 7.5], max: [1, 1, 11] });
	expect(result.geometry.bodies[2]?.bounds).toEqual({ min: [-1, -1, 0.5], max: [1, 1, 4] });
	expect(result.bodies[2]).toMatchObject({ hostId: 'base-1', attachedSide: 'bottom' });
});
test('polar pose honors its pivot, radius, rotation and offset', () => {
	const result = buildBodies([
		wing(3),
		createTypologyPart('pose', {
			type: 'polar',
			on: 'wing-1',
			pivot: [1, 0, 0],
			angle: Math.PI / 2,
			radiusM: 5,
			offset: [1, 1, 0]
		})
	]);
	expect(result.parts[1]?.status).toBe('applied');
	const extent = result.geometry.bodies[0]?.bounds;
	expect(extent?.min[0]).toBeCloseTo(0);
	expect(extent?.max[0]).toBeCloseTo(4);
	expect(extent?.min[1]).toBeCloseTo(4);
	expect(extent?.max[1]).toBeCloseTo(8);
});
test('story poses expose the setback and compose with rotation', () => {
	const setback = buildBodies([wing(0), createTypologyPart('pose', { type: 'setback', stepM: 1 })]);
	const terrace = setback.geometry.bodies[0]?.faces.filter(({ id }) =>
		id.face.startsWith('story/1/top/exposed')
	);
	const terraceArea = terrace?.reduce(
		(area, { outerM }) => area + measurePolygon(outerM.map(([east, north]) => [east, north])).area,
		0
	);
	expect(terraceArea).toBeCloseTo(12);
	const rotated = buildBodies([
		wing(0),
		createTypologyPart('pose', { type: 'turn', pitch: 0.2, roll: 0.1 }),
		createTypologyPart('pose', { type: 'twist', angle: 0.2 }),
		createTypologyPart('pose', { type: 'setback', stepM: 0.5 })
	]);
	expect(rotated.parts.every(({ status }) => status === 'applied')).toBe(true);
	expect(rotated.bodies[0]?.storyPose).toEqual({ angle: 0.2, setbackM: 0.5 });
	expect(rotated.geometry.bodies[0]?.faces.some(({ id }) => id.face === 'story/2/top')).toBe(true);
});

test.each(['cantilever', 'hang'] as const)('%s places a load-bearing contact', (type) => {
	const result = buildBodies([
		createTypologyPart('mass', { type: 'box', role: 'base', width: 6, elevationM: 5 }),
		createTypologyPart('mass', { type: 'box', role: 'annex', width: 2, on: 'base-1' }),
		createTypologyPart('pose', { type, on: 'annex-1', dropM: 0.5, reachM: 1.5 })
	]);
	expect(result.parts[2]?.status).toBe('applied');
	expect(result.physicalBearings[0]).toMatchObject({
		mode: type === 'hang' ? 'tie' : 'moment',
		seat: { module: 'annex-1' },
		bearing: { module: 'base-1' }
	});
	if (type === 'hang') expect(result.geometry.bodies[1]?.bounds.max[2]).toBe(4.5);
	else expect(result.geometry.bodies[1]?.bounds.min[0]).toBe(0.5);
});

test.each(['court', 'well', 'passage', 'arch', 'recess', 'loggia', 'sink', 'pierce'] as const)(
	'cut %s emits a rim and a void without closing the opening',
	(type) => {
		const result = buildBodies([wing(0), createTypologyPart('cut', { type, story: 1 })]);
		expect(result.parts[1]?.status).toBe('applied');
		expect(result.openings.length).toBeGreaterThanOrEqual(1);
		expect(result.voidFaces.length).toBeGreaterThan(0);
		expect(result.geometry.bodies[0]?.faces.some(({ holesM }) => holesM.length > 0)).toBe(true);
	}
);

test('cut fit rejects out-of-range stories and insufficient material margins', () => {
	const result = buildBodies([
		wing(0),
		createTypologyPart('cut', { type: 'sink', story: 0 }),
		createTypologyPart('cut', { type: 'sink', widthM: 4 }),
		createTypologyPart('cut', { type: 'sink', depthM: 4 })
	]);
	expect(result.parts.slice(1).map((part) => part.status === 'skipped' && part.reason)).toEqual([
		'no-fit',
		'no-fit',
		'no-fit'
	]);
	expect(result.openings).toEqual([]);
});

test.each([
	['deck', 0],
	['stair', 1.75],
	['ramp', 0.7],
	['tube', 0]
] as const)('%s fits facing ports with the requested circulation clearance', (type, elevationM) => {
	const result = buildBodies([
		wing(-5),
		createTypologyPart('mass', {
			type: 'box',
			role: 'wing',
			width: 4,
			stories: 2,
			offsetM: [5, 0],
			elevationM
		}),
		createTypologyPart('span', {
			type,
			from: 'wing-1.east',
			to: 'wing-2.west',
			widthM: 1,
			clearanceM: 1.9
		})
	]);
	expect(result.parts[2]?.status).toBe('applied');
	expect(result.geometry.spans[0]?.faces.flat(2).every(Number.isFinite)).toBe(true);
	const contacts = result.spanContacts[0]?.contacts;
	expect((contacts?.[1][2] ?? 0) - (contacts?.[0][2] ?? 0)).toBeCloseTo(elevationM);
});
test('a steep ramp cannot fit, and a span with a missing port does not draw', () => {
	let draws = 0;
	const result = buildBodies([
		wing(-5),
		createTypologyPart('mass', {
			type: 'box',
			role: 'wing',
			width: 4,
			stories: 2,
			offsetM: [5, 0],
			elevationM: 2
		}),
		createTypologyPart('span', { type: 'ramp', from: 'wing-1.east', to: 'wing-2.west' }),
		createTypologyPart('span', {
			type: 'deck',
			from: 'wing-1.east',
			to: 'wing-9.west',
			maxSpanM: () => ++draws
		})
	]);
	expect(result.parts[2]).toMatchObject({ status: 'skipped', reason: 'no-fit' });
	expect(result.parts[3]).toMatchObject({
		status: 'skipped',
		reason: 'missing-target',
		bodies: [
			{ body: 'wing-1', status: 'skipped', reason: 'missing-target' },
			{ body: 'wing-9', status: 'skipped', reason: 'missing-target' }
		]
	});
	expect(draws).toBe(0);
});
test('body execution leaves the structure and dress parts in application order', () => {
	const result = buildBodies(
		[
			createTypologyPart('dress', { type: 'roof', on: 'wing' }),
			createTypologyPart('frame', { type: 'grid', on: 'wing' }),
			wing(0)
		],
		[
			{ kind: 'dress', options: { type: 'opening' } },
			{ kind: 'frame', options: { type: 'braced' } }
		]
	);
	expect(result.parts).toHaveLength(1);
	expect(result.remainingParts.map(({ source }) => source.options.type)).toEqual([
		'grid',
		'braced',
		'roof',
		'opening'
	]);
});
