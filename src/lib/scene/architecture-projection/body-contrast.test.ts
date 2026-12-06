import { expect, test } from 'bun:test';
import { Box3, Vector3 } from 'three';
import { PlaceableObject, type Shape } from '../../core/object';
import type { ArchitecturePartState } from '../../world/architecture-graph';
import { readSurfaceContact, type Drawable } from '../surface';
import { paintBodyContrast, projectBodyGeometry, projectModuleStudyParts } from './index';

const box = (x: number, y: number, z = 0): Shape => ({
	kind: 'box',
	center: [x, y, z],
	size: [1, 1, 1],
	rotation: 0
});

const parts = [
	{ id: 'module/a', slot: 'module', shape: box(0, 0) },
	{ id: 'module/b', slot: 'module', shape: box(1.0005, 0) },
	{
		id: 'module/c',
		slot: 'module',
		shape: {
			kind: 'prism',
			polygon: [
				[1.3, 0.3],
				[2.3, 0.3],
				[1.8, 1.3]
			],
			base: -0.5,
			top: 0.5
		}
	},
	{ id: 'module/d', slot: 'module', shape: box(0.9, 1.6) },
	{ id: 'module/e', slot: 'module', shape: box(-0.1, 0.9) },
	{ id: 'module/upstairs', slot: 'module', shape: box(0, 0, 2) },
	{ id: 'port', slot: 'port', shape: box(0, 0) }
] as const;

const faces = projectBodyGeometry(
	{
		faces: [
			{
				parent: 'b',
				slot: 'module',
				outerM: [
					[0.5005, -0.5, -0.5],
					[1.5005, -0.5, -0.5],
					[1.5005, 0.5, -0.5]
				],
				holesM: []
			},
			{
				parent: 'mesh',
				slot: 'module',
				outerM: [
					[0, 0, 2],
					[1, 0, 2],
					[0, 1, 2]
				],
				holesM: []
			}
		]
	},
	[]
);

function project(
	state?: ArchitecturePartState,
	ordered: readonly (typeof parts)[number][] = parts
) {
	const object = PlaceableObject.create({
		id: 'contrast-study',
		slots: ['module', 'port'],
		parts: ordered,
		footprint: { width: 3, depth: 3 },
		anchors: []
	});
	const states = state && new Map([['module/a', state]]);
	return [...projectModuleStudyParts(object, states || undefined), ...faces];
}

function colors(drawables: readonly Drawable[]) {
	return Object.fromEntries(drawables.map(({ id, color }) => [id, color]));
}

test('body IDs and 3D contact determine tones in a five-body ring', () => {
	const projected = project();
	const painted = paintBodyContrast(projected);
	const color = colors(painted);
	for (const [a, b] of ['ab', 'bc', 'cd', 'de', 'ea'])
		expect(color[`module/${a}`], `${a} touches ${b}`).not.toBe(color[`module/${b}`]);
	expect(color['["b","module"]']).toBe(color['module/b']);
	expect(color['["mesh","module"]']).not.toBe(color['module/upstairs']);
	expect(color['["mesh","module"]']).toBe(color['module/a']);
	expect(color.port).toBe('--scheme-port');
	expect(painted.map(({ id }) => id)).toEqual(projected.map(({ id }) => id));
	painted.forEach((drawable, index) => expect(drawable.shape).toBe(projected[index].shape));
	expect(colors(paintBodyContrast(project(undefined, [...parts].reverse())))).toEqual(color);
	expect(paintBodyContrast(painted)).toEqual(painted);
});

test('repairs greedy color exhaustion at four neighbors when the component is colorable', () => {
	const drawables: Drawable[] = [];
	const contacts: [string, string][] = [];
	// Children are side by side, one level below their parent. Their postorder IDs force
	// the first pass to put all four tones on the root's children.
	function addBranch(rank: number, x: number, z: number): string {
		const children = Array.from({ length: rank }, (_, index) =>
			addBranch(index, x + 2 ** (index + 1) - 2, z - 1)
		);
		const id = JSON.stringify([String(drawables.length).padStart(2, '0'), 'module']);
		const width = 2 ** (rank + 1) - 1;
		drawables.push({
			id,
			color: '--model-pink',
			finish: 'matte',
			shape: { kind: 'box', center: [x + width / 2, 0, z], size: [width, 1, 1], rotation: 0 }
		});
		for (const child of children) contacts.push([id, child]);
		return id;
	}
	addBranch(4, 0, 0);
	const color = colors(paintBodyContrast(drawables));
	for (const [a, b] of contacts) expect(color[a], `${a} touches ${b}`).not.toBe(color[b]);
});

test.each([
	['selected', '--scheme-selected'],
	['unsupported', '--scheme-diagnostic'],
	['rejected', '--scheme-diagnostic'],
	['ghost', '--model-acrylic']
] as const)('%s overlays its body and leaves every other base tone identical', (state, overlay) => {
	const base = colors(paintBodyContrast(project()));
	expect(colors(paintBodyContrast(project(state)))).toEqual({ ...base, 'module/a': overlay });
});

test('separates neighboring bodies across paired setback gaps without adding extra drawable fields', () => {
	const moduleBox = (x: number): Shape => ({
		kind: 'box',
		center: [x, 0, 0],
		size: [3, 3, 3],
		rotation: 0
	});
	const insetPair: readonly Drawable[] = [
		{ id: 'module/west', color: '--model-white', finish: 'matte', shape: moduleBox(0) },
		{ id: 'module/east', color: '--model-white', finish: 'matte', shape: moduleBox(3.7) }
	];
	const painted = paintBodyContrast(insetPair);
	expect(painted[0].color).not.toBe(painted[1].color);
	for (const drawable of painted) expect('contrastBody' in drawable).toBe(false);
});

test('an off-center intervening body blocks adjacency along the bridge segment', () => {
	const a = new Box3(new Vector3(-1, 0, 0), new Vector3(0, 1, 1));
	const b = new Box3(new Vector3(0.9, 0, 0), new Vector3(1.9, 1, 1));
	const blocker = new Box3(new Vector3(0.1, 0, 0), new Vector3(0.3, 1, 1));
	expect(readSurfaceContact(a, b, [a, b])).toBe(true);
	expect(readSurfaceContact(a, b, [a, b, blocker])).toBe(false);
});

test('corner-touching blockers stay symmetric regardless of body order', () => {
	const a = new Box3(new Vector3(-1, -1, 0), new Vector3(0, 0, 1));
	const b = new Box3(new Vector3(0.5, 0.18, 0), new Vector3(1.5, 1.18, 1));
	const cornerBlocker = new Box3(new Vector3(0.25, 0.02, 0), new Vector3(0.4, 0.09, 1));
	expect(readSurfaceContact(a, b, [a, b, cornerBlocker])).toBe(false);
	expect(readSurfaceContact(b, a, [a, b, cornerBlocker])).toBe(false);
});
