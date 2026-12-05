import { defaults } from '../../../config/architecture-study';
import { objectPortVersion } from '../../core/object';
import { expect, test } from 'bun:test';
import { example } from './example';
import { moduleStudySurfaces, projectSpecimenMassing } from './index';

test('the supported span projects both hosts and one attached room', () => {
	const { drawables, measurements } = example();
	expect(drawables.length).toBeGreaterThan(2);
	expect(measurements.find(({ id }) => id === 'roof-hosts')?.value).toBe(2);
	expect(measurements.find(({ id }) => id === 'plug-in-rooms')?.value).toBe(1);
});

test('the module study paints every slot with a model material token', () => {
	const slots = Object.entries(moduleStudySurfaces);
	expect(slots.map(([slot]) => slot)).toEqual([
		'plinth',
		'upper-stratum',
		'lower-stratum',
		'foundation',
		'basement',
		'module',
		'selected',
		'unsupported',
		'ghost',
		'collar',
		'gangway',
		'port',
		'rejected'
	]);
	expect(slots.every(([, { color }]) => color.startsWith('--model-'))).toBe(true);
});

test('crown cladding projects finite indexed faces in three dimensions', () => {
	const face = [
		[1, 0, 3],
		[1, 1, 3],
		[1, 1, 4],
		[1, 0, 4]
	] as const;
	const [panel] = projectSpecimenMassing(
		[
			{
				id: 'module/upper',
				color: moduleStudySurfaces.module.color,
				finish: 'matte',
				shape: { kind: 'mesh', positions: [], indices: [] }
			}
		],
		[
			{
				id: 'upper',
				cells: ['cell'],
				ports: [],
				patches: [
					{
						id: 'wall',
						cell: 'cell',
						across: null,
						loop: face,
						inset: face,
						vertices: ['a', 'b', 'c', 'd'],
						triangles: [
							['a', 'b', 'c'],
							['a', 'c', 'd']
						],
						normal: [1, 0, 0],
						dockable: true
					}
				]
			}
		],
		{ upper: 'glazed-crown' }
	).filter(({ id }) => id === 'panel/upper/wall');
	if (panel?.shape.kind !== 'mesh') throw new Error('Expected crown cladding');
	expect(panel.shape.positions).toHaveLength(12);
	expect(panel.shape.positions.every(Number.isFinite)).toBe(true);
	expect(panel.shape.positions[2]).toBeGreaterThan(3);
	expect(panel.shape.indices).toEqual([0, 1, 2, 0, 2, 3]);
});

test('a leaning dock collar follows the resolved bearing line in all three dimensions', () => {
	const normal = [Math.sqrt(0.99), 0, 0.1] as const;
	const contact = [1, 2, 3] as const;
	const port = {
		owner: 'core',
		socket: 'seat',
		version: objectPortVersion,
		role: { cell: 'core-cell', across: 'dock-cell', facing: 'side' },
		aperture: [],
		frame: { normal, origin: contact, u: [0, 1, 0], v: [-normal[2], 0, normal[0]] }
	} as const;
	const [collar] = projectSpecimenMassing([], [], {}, [
		{ id: 'dock', core: port, port, contact, throughM: 0.7 }
	]);
	if (collar.shape.kind !== 'mesh') throw new Error('Expected a 3D collar');
	const { positions } = collar.shape;
	const capCenter = (cap: number, axis: number) =>
		[0, 1, 2, 3].reduce((sum, i) => sum + positions[(cap * 4 + i) * 3 + axis], 0) / 4;
	for (const axis of [0, 1, 2] as const)
		expect(capCenter(1, axis) - capCenter(0, axis)).toBeCloseTo(
			(defaults.specimenCollarEmbedM + 0.7) * normal[axis]
		);
});
