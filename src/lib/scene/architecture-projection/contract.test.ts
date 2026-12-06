import { defaults } from '../../../config/architecture-study';
import { objectPortVersion, PlaceableObject } from '../../core/object';
import { architectureSlots } from '../../world/architecture-graph';
import { expect, test } from 'bun:test';
import { example } from './example';
import {
	moduleStudySurfaces,
	projectBodyGeometry,
	projectModuleStudyParts,
	projectSpecimenMassing
} from './index';

test('the supported span projects both hosts and one attached room', () => {
	const { drawables, measurements } = example();
	expect(drawables.length).toBeGreaterThan(2);
	expect(measurements.find(({ id }) => id === 'roof-hosts')?.value).toBe(2);
	expect(measurements.find(({ id }) => id === 'plug-in-rooms')?.value).toBe(1);
});

test('body projection accepts a face with only its parent, slot and boundary loops', () => {
	const [drawable] = projectBodyGeometry(
		{
			faces: [
				{
					parent: 'room',
					slot: 'guest',
					outerM: [
						[0, 0, 0],
						[1, 0, 0],
						[0, 1, 0]
					],
					holesM: []
				}
			]
		},
		[]
	);

	expect(drawable).toMatchObject({
		id: '["room","guest"]',
		color: '--scheme-guest',
		shape: { kind: 'mesh', positions: [0, 0, 0, 1, 0, 0, 0, 1, 0] }
	});
	if (drawable.shape.kind !== 'mesh') throw new Error('Expected a projected mesh');
	expect(drawable.shape.indices.toSorted()).toEqual([0, 1, 2]);
});

test('fixed module faces keep the model pink and walkable gangways use path pink', () => {
	const outerM = [
		[0, 0, 0],
		[1, 0, 0],
		[0, 1, 0]
	] as const;
	const drawables = projectBodyGeometry(
		{
			faces: (['module', 'gangway'] as const).map((slot) => ({
				parent: 'room',
				slot,
				outerM,
				holesM: []
			}))
		},
		[]
	);
	expect(drawables[0]).toMatchObject({ color: '--model-pink', surfaceRole: 'body' });
	expect(drawables[1]).toMatchObject({ color: '--cat-business', surfaceRole: 'flow' });
	expect(moduleStudySurfaces.module.color).toBe('--model-white');
	expect(moduleStudySurfaces.span.surfaceRole).toBe('accent');
	expect(moduleStudySurfaces.port.surfaceRole).toBe('accent');
});

test('the module study keeps interactive states separate from material slots', () => {
	expect(Object.keys(moduleStudySurfaces)).toEqual([...architectureSlots]);
	const shape = { kind: 'box', center: [0, 0, 0], size: [1, 1, 1], rotation: 0 } as const;
	const object = PlaceableObject.create({
		id: 'study',
		slots: ['module', 'port'],
		parts: [
			{ id: 'plain', slot: 'module', shape },
			{ id: 'selected', slot: 'module', shape },
			{ id: 'unsupported', slot: 'module', shape },
			{ id: 'ghost', slot: 'module', shape },
			{ id: 'rejected', slot: 'port', shape }
		],
		footprint: { width: 1, depth: 1 },
		anchors: []
	});
	const parts = projectModuleStudyParts(
		object,
		new Map([
			['selected', 'selected'],
			['unsupported', 'unsupported'],
			['ghost', 'ghost'],
			['rejected', 'rejected']
		])
	);
	expect(parts.map(({ color }) => color)).toEqual([
		'--model-white',
		'--scheme-selected',
		'--scheme-diagnostic',
		'--model-acrylic',
		'--scheme-diagnostic'
	]);
	expect(parts[3]).toMatchObject({ finish: 'glass', fillAlpha: defaults.moduleGhostOpacity });
	expect(parts.map(({ surfaceRole }) => surfaceRole)).toEqual([
		'body',
		'diagnostic',
		'diagnostic',
		'body',
		'diagnostic'
	]);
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
