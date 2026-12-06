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
	object,
	oneOf,
	optional,
	point3,
	readArray,
	readFields,
	readTag,
	required,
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

const readView = oneOf<View>({ iso: true, plan: true });
const finish = oneOf<Finish>({
	matte: true,
	gloss: true,
	glass: true,
	line: true,
	terrain: true,
	shadow: true
});
const surfaceRole = oneOf<SurfaceRole>({
	body: true,
	structure: true,
	flow: true,
	accent: true,
	diagnostic: true,
	ground: true
});

function drawableReader(registry: MeshRegistry | undefined, budget: Budget): Reader<WireDrawable> {
	const numbers: Reader<number[]> = (value, path) =>
		readArray(value, path, defaults.codeMaxVertices * 3, coordinate);
	const readers = {
		cityBody: optional(
			object(
				{
					kind: oneOf({ detached: true, block: true, center: true }),
					levels: coordinate,
					drawn: bool,
					role: oneOf({
						body: true,
						roof: true,
						storeys: true,
						joints: true,
						block: true,
						'block-roof': true,
						'block-storeys': true,
						contact: true,
						cast: true
					}),
					shellLayer: optional(oneOf({ solid: true, connected: true })),
					boxShade: optional(bool)
				},
				['kind', 'levels', 'drawn', 'role']
			)
		),
		id: text,
		shape: (value, path) => readShape(value, path, registry, budget),
		color,
		finish,
		surfaceRole: optional(surfaceRole),
		flat: optional(bool),
		preserveColor: optional(bool),
		opacity: optional(opacity),
		grain: optional(object({ amount: coordinate, cellM: coordinate }, ['amount', 'cellM'])),
		stroke: optional(
			object(
				{
					color,
					width: coordinate,
					opacity: coordinate,
					hidden: optional(coordinate),
					recede: optional(coordinate)
				},
				['color', 'width', 'opacity']
			)
		),
		useColor: optional(color),
		heightScale: optional(coordinate),
		terrainField: optional((value, path) => readTerrain(value, path, budget)),
		boundaryStroke: optional(bool),
		creaseAngleRad: optional(coordinate),
		creaseGroups: optional((value, path) =>
			readArray(value, path, defaults.codeMaxVertices * 3, (end, at) => {
				if (typeof end !== 'number') throw new RangeError(`${at}: expected an integer index`);
				return end;
			})
		),
		strokeSegments: optional(numbers),
		visible: optional(bool),
		time: optional(object({ born: coordinate, died: optional(coordinate) }, ['born'])),
		fillVisible: optional(bool),
		fillAlpha: optional(coordinate),
		colorMix: optional(object({ token: color, amount: coordinate }, ['token', 'amount'])),
		vertical: optional(
			object({ scale: coordinate, pivot: coordinate, offset: optional(coordinate) }, [
				'scale',
				'pivot'
			])
		),
		section: optional(object({ normal: point3, constant: coordinate }, ['normal', 'constant'])),
		occlude: optional(bool),
		hatch: optional(coordinate),
		faces: optional(
			object({ top: coordinate, lit: coordinate, shadow: coordinate }, ['top', 'lit', 'shadow'])
		),
		warp: optional(
			object({ fill: numbers, stroke: optional(numbers), amount: coordinate }, ['fill', 'amount'])
		)
	} satisfies { [K in keyof FrameDrawable]-?: Reader<WireDrawable[K]> };
	return (value, path) => {
		const drawable = required(readFields(value, path, readers), path, [
			'id',
			'shape',
			'color',
			'finish'
		]);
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

const readReading: Reader<KpiReading> = object(
	{
		id: text,
		label: text,
		value: (value, path) =>
			value === null || typeof value === 'string' ? value : coordinate(value, path),
		unit: optional(text),
		precision: optional(precision)
	} satisfies { [K in keyof KpiReading]-?: Reader<KpiReading[K]> },
	['id', 'label', 'value']
);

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
		const output = object(
			{ kind: oneOf({ request: true }), input: (value) => normalizeInput(schema, value) },
			['kind', 'input']
		)(value, path);
		return { output, transfer };
	}
	if (kind !== 'frame') invalid(path, 'expected a request or frame');
	const budget = {
		vertices: defaults.codeMaxVertices,
		triangles: defaults.codeMaxTriangles,
		terrainTexels: defaults.codeMaxTerrainTexels
	};
	const output = object(
		{
			kind: oneOf({ frame: true }),
			input: (value) => normalizeInput(schema, value, true),
			view: optional(readView),
			drawables: (value, path) =>
				uniqueIds(
					readArray(value, path, defaults.codeMaxDrawables, drawableReader(registry, budget)),
					path
				),
			readings: (value, path) =>
				uniqueIds(readArray(value, path, defaults.codeMaxReadings, readReading), path)
		},
		['kind', 'input', 'drawables', 'readings']
	)(value, path);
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
