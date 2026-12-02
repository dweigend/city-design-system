import { expect, test } from 'bun:test';
import { PlaceableObject, type Shape } from '$lib/core/object';
import { defineInput } from '$lib/core/params';
import { defaults } from '../../config/inspector';
import { createMeshRegistry, decodeOutput, encodeOutput } from './codec';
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
