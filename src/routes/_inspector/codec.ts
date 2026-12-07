import earcut from 'earcut';
import { readCreaseGroups, readShapeTriangleCount } from '$lib/core/mesh';
import { resolveExtrusionProfile } from '$lib/core/object';
import type { InputSchema } from '$lib/core/params';
import { invalid, normalizeInput } from './input';
import {
	readShape,
	readTerrain,
	type Budget,
	type MeshRegistry,
	type WireShape
} from './geometry-codec';
import {
	bool,
	coordinate,
	list,
	object,
	oneOf,
	optional,
	point3,
	readArray,
	readTag,
	text,
	type Reader
} from './readers';
import type { View } from '$lib/scene/stage';
import type { Finish, SurfaceRole } from '$lib/scene/surface';
import type { KpiReading } from '$lib/ui/inspector';
import { defaults } from '../../config/inspector';
import type { Frame, FrameDrawable, PresetOutput } from './types';

type WireDrawable = Omit<FrameDrawable, 'shape'> & { shape: WireShape };
type WireFrame = Omit<Frame, 'drawables' | 'stage'> & { drawables: readonly WireDrawable[] };
export { createMeshRegistry } from './geometry-codec';
export type WireOutput = Exclude<PresetOutput, Frame> | WireFrame;

const color: Reader<`--${string}`> = (value, path) => {
	if (typeof value !== 'string' || !/^--[a-z][a-z0-9-]*$/.test(value))
		invalid(path, 'expected a color token');
	return value as `--${string}`;
};
const opacity: Reader<`--alpha-${string}`> = (value, path) => {
	if (typeof value !== 'string' || !/^--alpha-[a-z0-9-]+$/.test(value))
		invalid(path, 'expected an opacity token');
	return value as `--alpha-${string}`;
};

const readView = oneOf<View>('iso', 'plan');
const finish = oneOf<Finish>('matte', 'gloss', 'glass', 'line', 'terrain', 'shadow');
const surfaceRole = oneOf<SurfaceRole>(
	'body',
	'structure',
	'flow',
	'accent',
	'diagnostic',
	'ground'
);

function drawableReader(registry: MeshRegistry | undefined, budget: Budget): Reader<WireDrawable> {
	const numbers = list(defaults.codeMaxVertices * 3, coordinate);
	const index: Reader<number> = (value, path) => {
		if (typeof value !== 'number') throw new RangeError(`${path}: expected an integer index`);
		return value;
	};
	const readDrawable = object({
		cityBody: optional(
			object({
				kind: oneOf('detached', 'block', 'center'),
				levels: coordinate,
				drawn: bool,
				role: oneOf(
					'body',
					'roof',
					'storeys',
					'joints',
					'block',
					'block-roof',
					'block-storeys',
					'contact',
					'cast'
				),
				shellLayer: optional(oneOf('solid', 'connected')),
				boxShade: optional(bool)
			})
		),
		id: text,
		shape: (value, path) => readShape(value, path, registry, budget),
		color,
		finish,
		surfaceRole: optional(surfaceRole),
		flat: optional(bool),
		preserveColor: optional(bool),
		opacity: optional(opacity),
		grain: optional(object({ amount: coordinate, cellM: coordinate })),
		stroke: optional(
			object({
				color,
				width: coordinate,
				opacity: coordinate,
				hidden: optional(coordinate),
				recede: optional(coordinate)
			})
		),
		useColor: optional(color),
		heightScale: optional(coordinate),
		terrainField: optional((value, path) => readTerrain(value, path, budget)),
		boundaryStroke: optional(bool),
		creaseAngleRad: optional(coordinate),
		creaseGroups: optional(list(defaults.codeMaxVertices * 3, index)),
		strokeSegments: optional(numbers),
		visible: optional(bool),
		time: optional(object({ born: coordinate, died: optional(coordinate) })),
		fillVisible: optional(bool),
		fillAlpha: optional(coordinate),
		colorMix: optional(object({ token: color, amount: coordinate })),
		vertical: optional(
			object({ scale: coordinate, pivot: coordinate, offset: optional(coordinate) })
		),
		section: optional(object({ normal: point3, constant: coordinate })),
		occlude: optional(bool),
		hatch: optional(coordinate),
		faces: optional(object({ top: coordinate, lit: coordinate, shadow: coordinate })),
		warp: optional(object({ fill: numbers, stroke: optional(numbers), amount: coordinate }))
	} satisfies { [K in keyof FrameDrawable]-?: Reader<WireDrawable[K]> });
	return (value, path) => {
		const drawable = readDrawable(value, path);
		validateCreaseGroups(drawable);
		if (
			drawable.shape.kind === 'mesh' &&
			drawable.shape.indices.length === 0 &&
			(drawable.fillVisible !== false || !drawable.strokeSegments?.length)
		)
			invalid(`${path}.shape`, 'expected a mesh with faces or explicit strokes');
		validateWarp(drawable, path);
		return drawable;
	};
}

function validateCreaseGroups({ shape, creaseGroups }: WireDrawable) {
	if (!creaseGroups?.length) return;
	const indexCount =
		shape.kind === 'mesh' ? shape.indices.length : readShapeTriangleCount(shape, earcut) * 3;
	readCreaseGroups(indexCount, creaseGroups);
}

function validateWarp({ shape, strokeSegments, warp }: WireDrawable, path: string) {
	if (strokeSegments && strokeSegments.length % 6 !== 0)
		invalid(
			`${path}.strokeSegments`,
			'expected explicit stroke segments with two XYZ endpoints each'
		);
	if (!warp) return;
	// The stage uses two horizontal offsets per XYZ vertex or explicit stroke endpoint.
	const fillOffsets = fillVertexCount(shape) * 2;
	if (warp.fill.length !== fillOffsets)
		invalid(`${path}.warp.fill`, `expected ${fillOffsets} offsets for fill vertices`);
	if (!warp.stroke) return;
	if (!strokeSegments)
		invalid(`${path}.warp.stroke`, 'expected explicit stroke segments with two XYZ endpoints each');
	const strokeOffsets = (strokeSegments.length / 3) * 2;
	if (warp.stroke.length !== strokeOffsets)
		invalid(
			`${path}.warp.stroke`,
			`expected ${strokeOffsets} offsets for explicit stroke endpoints`
		);
}

function fillVertexCount(shape: WireShape) {
	if (shape.kind === 'mesh') return shape.positions.length / 3;
	const { ring, base, top } = resolveExtrusionProfile(shape);
	return ring.length * (base === top ? 1 : 2);
}

const precision: Reader<number> = (value, path) => {
	const digits = coordinate(value, path);
	if (!Number.isInteger(digits) || digits < 0 || digits > 100)
		invalid(path, 'expected 0–100 decimal places');
	return digits;
};

const readReading: Reader<KpiReading> = object({
	id: text,
	label: text,
	value: (value, path) =>
		value === null || typeof value === 'string' ? value : coordinate(value, path),
	unit: optional(text),
	precision: optional(precision)
} satisfies { [K in keyof KpiReading]-?: Reader<KpiReading[K]> });

function uniqueIds<T extends { id: string }>(items: T[], path: string) {
	const seen = new Set<string>();
	for (const { id } of items) {
		if (seen.has(id)) invalid(path, `duplicate id "${id}"`);
		seen.add(id);
	}
	return items;
}

export function encodeOutput(value: unknown, schema: InputSchema, registry?: MeshRegistry) {
	const path = 'Preset output';
	const transfer: ArrayBuffer[] = [];
	const kind = readTag(value, path);
	if (kind === 'request') {
		const output = object({
			kind: oneOf('request'),
			input: (value) => normalizeInput(schema, value)
		})(value, path);
		return { output, transfer };
	}
	if (kind !== 'frame') invalid(path, 'expected a request or frame');
	const budget = {
		vertices: defaults.codeMaxVertices,
		triangles: defaults.codeMaxTriangles,
		terrainTexels: defaults.codeMaxTerrainTexels
	};
	const output = object({
		kind: oneOf('frame'),
		input: (value) => normalizeInput(schema, value, true),
		view: optional(readView),
		drawables: (value, path) =>
			uniqueIds(
				readArray(value, path, defaults.codeMaxDrawables, drawableReader(registry, budget)),
				path
			),
		readings: (value, path) =>
			uniqueIds(readArray(value, path, defaults.codeMaxReadings, readReading), path)
	})(value, path);
	for (const { shape, terrainField } of output.drawables) {
		if (shape.kind === 'mesh') transfer.push(shape.positions.buffer, shape.indices.buffer);
		if (terrainField) transfer.push(terrainField.samples.buffer as ArrayBuffer);
	}
	return { output, transfer };
}

/** Restores the scene's ordinary mesh arrays from the worker's private transfer channel. */
export function decodeOutput(output: WireOutput): PresetOutput {
	if (output.kind === 'request') return output;
	return {
		...output,
		drawables: output.drawables.map(({ shape, ...drawable }) => ({
			...drawable,
			shape:
				shape.kind === 'mesh'
					? {
							kind: 'mesh',
							positions: Array.from(shape.positions),
							indices: Array.from(shape.indices)
						}
					: shape
		}))
	};
}
