import earcut from 'earcut';
import { readCreaseGroups, readShapeTriangleCount } from '$lib/core/mesh';
import { resolveExtrusionProfile } from '$lib/core/object';
import type { InputSchema } from '$lib/core/params';
import * as geometry from './geometry-codec';
import type { View } from '$lib/scene/stage';
import type { Finish, SurfaceRole } from '$lib/scene/surface';
import type { KpiReading } from '$lib/ui/inspector';
import { defaults } from '../../config/inspector';
import type { Frame, FrameDrawable, PresetOutput } from './types';
import * as read from './readers';
const { coordinate: number, optional, oneOf, object, fields } = read;
type WireDrawable = Omit<FrameDrawable, 'shape'> & { shape: geometry.WireShape };
type WireFrame = Omit<Frame, 'drawables' | 'stage' | 'timing'> & {
	drawables: readonly WireDrawable[];
};
export { createMeshRegistry } from './geometry-codec';
export type WireOutput = Exclude<PresetOutput, Frame> | WireFrame;
function token<T extends string>(pattern: RegExp, label: string) {
	return (value: unknown, path: string) => {
		if (typeof value !== 'string' || !pattern.test(value))
			read.invalid(path, `expected a ${label} token`);
		return value as T;
	};
}
const color = token<`--${string}`>(/^--[a-z][a-z0-9-]*$/, 'color');
const opacity = token<`--alpha-${string}`>(/^--alpha-[a-z0-9-]+$/, 'opacity');
const readView = oneOf<View>('iso', 'plan');
const finish = oneOf<Finish>('matte', 'gloss', 'glass', 'line', 'terrain', 'shadow');
const roles: readonly SurfaceRole[] = [
	'body',
	'structure',
	'flow',
	'accent',
	'diagnostic',
	'ground'
];
const flag = optional(read.bool);
const scalar = optional(number);
const vector = read.list(defaults.codeMaxVertices * 3, number);
const volumes = ['body', 'roof', 'storeys', 'joints'] as const;
const blocks = ['block', 'block-roof', 'block-storeys'] as const;
const bodyRole = oneOf(...volumes, ...blocks, 'contact', 'cast');
const cityBody = object({
	kind: oneOf('detached', 'block', 'center'),
	levels: number,
	drawn: read.bool,
	role: bodyRole,
	shellLayer: optional(oneOf('solid', 'connected')),
	boxShade: flag
});
const stroke = object({
	color,
	...fields(number, 'width', 'opacity'),
	hidden: scalar,
	recede: scalar
});
const vertical = object({ scale: number, pivot: number, offset: scalar });
const index: read.Reader<number> = (value, path) => {
	if (typeof value !== 'number') throw new RangeError(`${path}: expected an integer index`);
	return value;
};
function drawableReader(
	registry: geometry.MeshRegistry | undefined,
	budget: geometry.Budget
): read.Reader<WireDrawable> {
	const readDrawable = object({
		cityBody: optional(cityBody),
		id: read.text,
		shape: (value, path) => geometry.readShape(value, path, budget, registry),
		color,
		finish,
		surfaceRole: optional(oneOf(...roles)),
		...fields(flag, 'flat', 'preserveColor', 'boundaryStroke', 'visible'),
		...fields(flag, 'fillVisible', 'occlude'),
		opacity: optional(opacity),
		grain: optional(object({ amount: number, cellM: number })),
		stroke: optional(stroke),
		useColor: optional(color),
		...fields(scalar, 'heightScale', 'creaseAngleRad', 'fillAlpha', 'hatch'),
		terrainField: optional((value, path) => geometry.readTerrain(value, path, budget)),
		creaseGroups: optional(read.list(defaults.codeMaxVertices * 3, index)),
		strokeSegments: optional(vector),
		time: optional(object({ born: number, died: scalar })),
		colorMix: optional(object({ token: color, amount: number })),
		vertical: optional(vertical),
		section: optional(object({ normal: read.point3, constant: number })),
		faces: optional(object(fields(number, 'top', 'lit', 'shadow'))),
		warp: optional(object({ fill: vector, stroke: optional(vector), amount: number }))
	} satisfies { [K in keyof FrameDrawable]-?: read.Reader<WireDrawable[K]> });
	return (value, path) => {
		const drawable = readDrawable(value, path);
		const { shape, creaseGroups } = drawable;
		if (creaseGroups?.length) {
			const indices =
				shape.kind === 'mesh' ? shape.indices.length : readShapeTriangleCount(shape, earcut) * 3;
			readCreaseGroups(indices, creaseGroups);
		}
		const empty = shape.kind === 'mesh' && shape.indices.length === 0;
		const strokeOnly = drawable.fillVisible === false && drawable.strokeSegments?.length;
		if (empty && !strokeOnly)
			read.invalid(`${path}.shape`, 'expected a mesh with faces or explicit strokes');
		validateWarp(drawable, path);
		return drawable;
	};
}
function validateWarp({ shape, strokeSegments, warp }: WireDrawable, path: string) {
	const strokeSize = strokeSegments?.length;
	const strokeError = 'expected explicit stroke segments with two XYZ endpoints each';
	if (strokeSize !== undefined && strokeSize % 6 !== 0)
		read.invalid(`${path}.strokeSegments`, strokeError);
	if (!warp) return;
	const vertices = shape.kind === 'mesh' ? shape.positions.length / 3 : prismVertexCount(shape);
	const fill = vertices * 2;
	if (warp.fill.length !== fill)
		read.invalid(`${path}.warp.fill`, `expected ${fill} offsets for fill vertices`);
	if (!warp.stroke) return;
	const at = `${path}.warp.stroke`;
	if (strokeSize === undefined) read.invalid(at, strokeError);
	const stroke = (strokeSize / 3) * 2;
	if (warp.stroke.length !== stroke)
		read.invalid(at, `expected ${stroke} offsets for explicit stroke endpoints`);
}
function prismVertexCount(shape: Exclude<geometry.WireShape, { kind: 'mesh' }>) {
	const { ring, base, top } = resolveExtrusionProfile(shape);
	return ring.length * (base === top ? 1 : 2);
}

const whole = (digits: number) => Number.isInteger(digits) && digits >= 0 && digits <= 100;
const precision = read.checked(number, whole, 'expected 0–100 decimal places');
const readReading: read.Reader<KpiReading> = object({
	...fields(read.text, 'id', 'label'),
	value: (value, path) =>
		value === null || typeof value === 'string' ? value : number(value, path),
	unit: optional(read.text),
	precision: optional(precision)
} satisfies { [K in keyof KpiReading]-?: read.Reader<KpiReading[K]> });
function distinct<T extends { id: string }>(limit: number, item: read.Reader<T>) {
	return (value: unknown, path: string) => {
		const items = read.readArray(value, path, limit, item);
		const seen = new Set<string>();
		for (const { id } of items) {
			if (seen.has(id)) read.invalid(path, `duplicate id "${id}"`);
			seen.add(id);
		}
		return items;
	};
}

const outputPath = 'Preset output';
export function encodeOutput(
	value: unknown,
	schema: InputSchema,
	registry?: geometry.MeshRegistry
) {
	const kind = read.readTag(value, outputPath);
	if (kind === 'frame') return encodeFrame(value, schema, registry);
	if (kind !== 'request') read.invalid(outputPath, 'expected a request or frame');
	const input = (value: unknown) => read.normalizeInput(schema, value);
	const output = object({ kind: oneOf('request'), input })(value, outputPath);
	return { output, transfer: [] };
}
export function encodeFrame(value: unknown, schema: InputSchema, registry?: geometry.MeshRegistry) {
	const transfer: ArrayBuffer[] = [];
	const budget = {
		vertices: defaults.codeMaxVertices,
		triangles: defaults.codeMaxTriangles,
		terrainTexels: defaults.codeMaxTerrainTexels
	};
	const output = object({
		kind: oneOf('frame'),
		input: (value) => read.normalizeInput(schema, value, true),
		view: optional(readView),
		drawables: distinct(defaults.codeMaxDrawables, drawableReader(registry, budget)),
		readings: distinct(defaults.codeMaxReadings, readReading)
	})(value, outputPath);
	for (const { shape, terrainField } of output.drawables) {
		if (shape.kind === 'mesh') transfer.push(shape.positions.buffer, shape.indices.buffer);
		if (terrainField) transfer.push(terrainField.samples.buffer as ArrayBuffer);
	}
	return { output, transfer };
}

/** Restores ordinary mesh arrays from the worker's private transfer channel. */
export function decodeOutput(output: WireOutput): PresetOutput {
	if (output.kind === 'request') return output;
	const drawables = output.drawables.map(({ shape, ...drawable }) => {
		if (shape.kind !== 'mesh') return { ...drawable, shape };
		const positions = Array.from(shape.positions);
		const indices = Array.from(shape.indices);
		return { ...drawable, shape: { kind: shape.kind, positions, indices } };
	});
	return { ...output, drawables };
}
