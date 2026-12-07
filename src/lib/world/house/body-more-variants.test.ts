import { expect, test } from 'bun:test';
import { buildBodies, wing } from './test-support-bodies';
import { createTypologyPart } from './index';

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

test('the tower core passes through the stack while the shaft twists in place', () => {
	const result = buildBodies([
		createTypologyPart('mass', { type: 'box', role: 'base', width: 8, stories: 2 }),
		createTypologyPart('mass', { type: 'box', role: 'shaft', width: 6, stories: 3, on: 'base-1' }),
		createTypologyPart('pose', { type: 'twist', on: 'shaft-1', angle: () => 0.3 }),
		createTypologyPart('mass', { type: 'round', role: 'crown', stories: 1, on: 'shaft-1' }),
		createTypologyPart('mass', {
			type: 'box',
			role: 'core',
			through: ['base-1', 'shaft-1', 'crown-1']
		})
	]);
	expect(result.parts.every(({ status }) => status === 'applied')).toBe(true);
	expect(result.geometry.bodies.map(({ id }) => id)).toEqual([
		'base-1',
		'shaft-1',
		'crown-1',
		'core-1'
	]);
	expect(result.geometry.bodies[3]?.heightM).toBe(21);
	expect(result.parts[4]?.part.options).toMatchObject({ angle: 0.3 });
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

test('distinct spans that cross in the same clearance cannot share the volume', () => {
	const at = (offsetM: readonly [number, number]) =>
		createTypologyPart('mass', { type: 'box', role: 'wing', width: 3, stories: 2, offsetM });
	const result = buildBodies([
		at([-4, 0]),
		at([4, 0]),
		at([0, -4]),
		at([0, 4]),
		createTypologyPart('span', { type: 'deck', from: 'wing-1.east', to: 'wing-2.west' }),
		createTypologyPart('span', { type: 'deck', from: 'wing-3.north', to: 'wing-4.south' })
	]);
	expect(result.geometry.spans).toHaveLength(1);
	expect(result.parts.at(-1)).toMatchObject({ status: 'skipped', reason: 'collision' });
});

test('crossing decks at different elevations respect each other’s headroom', () => {
	const at = (offsetM: readonly [number, number], elevationM?: number) =>
		createTypologyPart('mass', {
			type: 'box',
			role: 'wing',
			width: 3,
			stories: 2,
			offsetM,
			elevationM
		});
	const low = createTypologyPart('span', {
		type: 'deck',
		from: 'wing-1.east',
		to: 'wing-2.west',
		clearanceM: 2
	});
	const high = createTypologyPart('span', {
		type: 'deck',
		from: 'wing-3.north',
		to: 'wing-4.south',
		clearanceM: 2
	});
	const masses = [at([-4, 0]), at([4, 0]), at([0, -4], 1), at([0, 4], 1)];
	for (const spans of [
		[low, high],
		[high, low]
	]) {
		const result = buildBodies([...masses, ...spans]);
		expect(result.geometry.spans).toHaveLength(1);
		expect(result.parts.at(-1)).toMatchObject({ status: 'skipped', reason: 'collision' });
	}
});

test('automatic user masses occupy free space within the site or skip when full', () => {
	const annex = { kind: 'mass', options: { type: 'box', role: 'annex', width: 3 } } as const;
	const fitting = buildBodies([wing(0)], [annex]);
	expect(fitting.parts[1]?.status).toBe('applied');
	const { min, max } = fitting.site.extent;
	const [centerEast, centerNorth] = fitting.site.center;
	const halfWidth = (max[0] - min[0]) / 2;
	const halfDepth = (max[1] - min[1]) / 2;
	expect(
		fitting.geometry.bodies[1]?.footprintM.every(
			([east, north]) =>
				Math.abs(east - centerEast) <= halfWidth && Math.abs(north - centerNorth) <= halfDepth
		)
	).toBe(true);
	const full = buildBodies([createTypologyPart('mass', { type: 'box', role: 'base' })], [annex]);
	expect(full.parts[1]).toMatchObject({ status: 'skipped', reason: 'collision' });
});
