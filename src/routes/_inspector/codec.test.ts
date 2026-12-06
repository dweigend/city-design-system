import { expect, test } from 'bun:test';
import { PlaceableObject, type Shape } from '$lib/core/object';
import { defineInput } from '$lib/core/params';
import { defaults } from '../../config/inspector';
import { createMeshRegistry, decodeOutput, encodeOutput } from './codec';
import { createSession } from './session';
import type { Frame } from './types';

const schema = defineInput({
	height: { label: 'Height', unit: 'm', min: 2, max: 10, step: 1, default: 4 }
});
const triangle = {
	kind: 'mesh',
	positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
	indices: [0, 1, 2]
} as const;

function frame(shape: Shape = triangle): Frame {
	return {
		kind: 'frame',
		input: { height: 4 },
		view: 'plan',
		drawables: [{ id: 'triangle', shape, color: '--paper', finish: 'matte' }],
		readings: [{ id: 'vertices', label: 'Vertices', value: 3 }]
	};
}

test('normalizes requests and requires complete canonical frame input', () => {
	expect(encodeOutput({ kind: 'request', input: { height: 12.5 } }, schema).output).toEqual({
		kind: 'request',
		input: { height: 10 }
	});
	expect(() => encodeOutput({ ...frame(), input: { height: 4.5 } }, schema)).toThrow(
		'must already be canonical'
	);
	expect(() => encodeOutput({ ...frame(), input: {} }, schema)).toThrow(
		'must already be canonical'
	);
});

test('transfers buffers for a registered PlaceableObject-backed mesh', () => {
	const owner = PlaceableObject.create({
		id: 'triangle',
		slots: ['surface'],
		parts: [{ id: 'triangle', slot: 'surface', shape: triangle }],
		footprint: { width: 1, depth: 1 },
		anchors: []
	});
	const meshes = createMeshRegistry();
	meshes.add(owner);
	const encoded = encodeOutput(frame(owner.parts[0].shape), schema, meshes);
	expect(encoded.transfer).toHaveLength(2);
	expect(decodeOutput(structuredClone(encoded.output, { transfer: encoded.transfer }))).toEqual(
		frame()
	);
	expect(encoded.transfer.every((buffer) => buffer.byteLength === 0)).toBe(true);
});

test('rejects unexpected keys, cycles and arbitrary accessors without calling them', () => {
	const extra = { ...frame(), telemetry: true };
	expect(() => encodeOutput(extra, schema)).toThrow('telemetry: unknown key');
	const value = frame();
	expect(() =>
		encodeOutput({ ...value, drawables: [{ ...value.drawables[0], unexpected: value }] }, schema)
	).toThrow('unexpected: unknown key');
	expect(() => encodeOutput({ ...value, input: { height: value } }, schema)).toThrow(
		'expected a primitive parameter'
	);
	const mesh = {
		...triangle,
		get positions(): never {
			throw new Error('getter called');
		}
	};
	expect(() => encodeOutput(frame(mesh), schema, createMeshRegistry())).toThrow(
		'positions: expected a data property'
	);
	const cycle: unknown[] = [];
	cycle.push(cycle);
	expect(() => encodeOutput({ ...value, readings: cycle }, schema)).toThrow(
		'expected a plain object'
	);
});

test('rejects Float32 overflow and invalid indices', () => {
	expect(() =>
		encodeOutput(
			frame({ ...triangle, positions: [Number.MAX_VALUE, ...triangle.positions.slice(1)] }),
			schema
		)
	).toThrow('Float32-representable');
	expect(() => encodeOutput(frame({ ...triangle, indices: [0, 1, 3] }), schema)).toThrow(
		'in-range'
	);
});

const emptyMesh = { kind: 'mesh', positions: [], indices: [] } as const;

test('rejects invalid crease group ends before publishing a frame or transferring its meshes', () => {
	const accepted = frame({
		...triangle,
		positions: [...triangle.positions, 1, 1, 0],
		indices: [0, 1, 2, 1, 3, 2]
	});
	const encoded = encodeOutput(accepted, schema);
	for (const creaseGroups of [
		[1, 6],
		[3, 7],
		[3, -1],
		[3, 2.5],
		[3, 0],
		[3, Infinity],
		[3, NaN]
	]) {
		const rejected = { ...accepted.drawables[0], id: 'invalid', creaseGroups };
		expect(() =>
			encodeOutput({ ...accepted, drawables: [...accepted.drawables, rejected] }, schema)
		).toThrow(RangeError);
	}
	expect(decodeOutput(encoded.output)).toEqual(accepted);
	expect(encoded.transfer.every((buffer) => buffer.byteLength > 0)).toBe(true);
});

test('checks prism crease groups against actual cap and wall indices', () => {
	const value = frame({
		kind: 'prism',
		polygon: [
			[0, 0],
			[1, 0],
			[0, 1]
		],
		base: 1,
		top: 1
	});
	const withGroups = (creaseGroups: number[]) => ({
		...value,
		drawables: [{ ...value.drawables[0], creaseGroups }]
	});
	const accepted = withGroups([0, 3, 3]);
	expect(decodeOutput(encodeOutput(accepted, schema).output)).toEqual(accepted);
	expect(() => encodeOutput(withGroups([6]), schema)).toThrow(RangeError);
});

test('accepts a stroke-only mesh with its fill hidden', () => {
	const value = frame(emptyMesh);
	const strokes = {
		...value,
		drawables: [{ ...value.drawables[0], fillVisible: false, strokeSegments: [0, 0, 0, 1, 0, 0] }]
	};
	expect(decodeOutput(encodeOutput(strokes, schema).output)).toEqual(strokes);
});

test('rejects an empty mesh with its fill visible even when it has strokes', () => {
	const value = frame(emptyMesh);
	const visible = {
		...value,
		drawables: [{ ...value.drawables[0], fillVisible: true, strokeSegments: [0, 0, 0, 1, 0, 0] }]
	};
	expect(() => encodeOutput(visible, schema)).toThrow(
		'expected a mesh with faces or explicit strokes'
	);
});

test('rejects empty mesh warp offsets and retains the last accepted frame', async () => {
	const accepted = frame();
	const rejected = {
		...accepted,
		drawables: [{ ...accepted.drawables[0], warp: { fill: [], amount: 1 } }],
		readings: []
	};
	const settled = Promise.withResolvers<void>();
	const session = createSession(
		{
			schema,
			presets: [
				{ id: 'triangle', label: 'Triangle', source: '// original', input: accepted.input }
			],
			initialFrame: accepted,
			initialView: 'plan',
			produce: () => accepted
		},
		({ revision, pending }) => {
			if (revision && !pending) settled.resolve();
		}
	);
	try {
		session.setCodeOpen(true);
		session.editSource(`export default () => (${JSON.stringify(rejected)})`);
		await settled.promise;
		expect(session.snapshot.diagnostics[0]?.message).toContain(
			'Preset output.drawables[0].warp.fill: expected 6 offsets'
		);
		expect(session.snapshot.frame).toBe(accepted);
	} finally {
		session.close();
	}
});

test('requires a pair of warp offsets per explicit stroke endpoint', () => {
	const value = frame();
	const drawable = {
		...value.drawables[0],
		strokeSegments: [0, 0, 0, 1, 0, 0],
		warp: { fill: [0, 0, 1, 0, 0, 1], stroke: [0, 0, 1, 0], amount: 1 }
	};
	const warped = { ...value, drawables: [drawable] };
	expect(decodeOutput(encodeOutput(warped, schema).output)).toEqual(warped);
	expect(() =>
		encodeOutput(
			{ ...value, drawables: [{ ...drawable, warp: { ...drawable.warp, stroke: [0, 0] } }] },
			schema
		)
	).toThrow('warp.stroke: expected 4 offsets');
	expect(() =>
		encodeOutput({ ...value, drawables: [{ ...drawable, strokeSegments: undefined }] }, schema)
	).toThrow('warp.stroke: expected explicit stroke segments');
});

test('counts fill offsets for boxes and prisms with a repeated closing point', () => {
	const box = { kind: 'box', center: [1, 2, 3], rotation: 1, size: [4, 5, 6] } as const;
	const flatPrism = {
		kind: 'prism',
		polygon: [
			[0, 0],
			[1, 0],
			[0, 1],
			[0, 0]
		],
		base: 2,
		top: 2
	} as const;
	for (const [shape, count] of [
		[box, 16],
		[flatPrism, 6],
		[{ ...flatPrism, top: 3 }, 12]
	] as const) {
		const value = frame(shape);
		const withOffsets = (count: number) => ({
			...value,
			drawables: [
				{ ...value.drawables[0], warp: { fill: Array<number>(count).fill(0), amount: 1 } }
			]
		});
		expect(decodeOutput(encodeOutput(withOffsets(count), schema).output)).toEqual(
			withOffsets(count)
		);
		expect(() => encodeOutput(withOffsets(count - 2), schema)).toThrow(
			`warp.fill: expected ${count} offsets`
		);
	}
});

test('rejects oversized terrain texture axes before uploading data', () => {
	const value = frame();
	expect(() =>
		encodeOutput(
			{
				...value,
				drawables: [
					{
						...value.drawables[0],
						terrainField: {
							columns: defaults.codeMaxTextureAxis + 1,
							rows: 1,
							width: 2,
							depth: 1,
							samples: new Float32Array()
						}
					}
				]
			},
			schema
		)
	).toThrow('terrain texture axis');
});

test('rejects explicit strokeSegments whose length is not divisible by six without warp', () => {
	const value = frame();
	expect(() =>
		encodeOutput(
			{
				...value,
				drawables: [{ ...value.drawables[0], strokeSegments: [0, 0, 0] }]
			},
			schema
		)
	).toThrow('strokeSegments: expected explicit stroke segments with two XYZ endpoints each');
});
