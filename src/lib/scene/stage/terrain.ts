import { defaults } from '../../../config/stage';
import {
	float,
	materialColor,
	mix,
	normalFlat,
	normalWorldGeometry,
	positionGeometry,
	positionWorld,
	vec2,
	vec3
} from 'three/tsl';
import {
	DataUtils,
	Sphere,
	type Box3,
	type BufferGeometry,
	type Mesh,
	type MeshBasicNodeMaterial,
	type Node,
	type WebGPURenderer
} from 'three/webgpu';
import type { Drawable, TerrainField } from '../surface';
import type { projectTerrainField } from './field';
import { readPartWarp, sampleTerrainCast, terrainVertexSampler, warpedPosition } from './warp';
import { terrainContour } from './individual-materials';
import { graphite, grain, type drawingPalette } from './tone';

const contourInterval = defaults.stageContourInterval;
const northWest = vec2(-Math.SQRT1_2, Math.SQRT1_2);

export function terrainColor(
	palette: ReturnType<typeof drawingPalette>,
	heightScale: Node<'float'>,
	field?: Node<'vec4'>
) {
	const height = field?.x ?? positionWorld.z.div(heightScale);
	const gradient = field ? field.yz.mul(heightScale) : normalWorldGeometry.xy.negate();
	const slope = gradient.length();
	const facing = gradient.negate().dot(northWest).div(slope.max(defaults.stageTerrainNormalFloor));
	const steepness = slope.smoothstep(...defaults.stageTerrainShadeSlope);
	const shading = steepness.mul(
		facing.mul(defaults.stageTerrainFacingLight).sub(defaults.stageTerrainDarken)
	);
	const bank = field
		? field.w
				.max(/* Exact arithmetic: clamp signed bank distances to the exterior. */ 0)
				.smoothstep(...defaults.stageBankShadeFadeM)
				.oneMinus()
				.mul(defaults.stageBankShadeStrength)
		: float(/* Exact arithmetic: absent terrain field contributes no bank shade. */ 0);
	const offset = shading
		.sub(bank)
		.add(
			palette.dark.mul(
				steepness.mul(defaults.stageDarkSteepnessLift).add(defaults.stageDarkTerrainLift)
			)
		)
		.mul(palette.hull.oneMinus());
	const paper = graphite(
		materialColor,
		offset,
		mix(
			steepness,
			float(/* Exact arithmetic: uniform grain factor in translucent hull mode. */ 1),
			palette.hull
		).mul(grain.shadow)
	);
	const minor = terrainContour(
		height,
		contourInterval,
		defaults.stageMinorContourRadiusPx,
		defaults.stageContourDotSpacingPx
	).mul(
		palette.dark.mul(defaults.stageDarkMinorContourInkShift).add(defaults.stageMinorContourInk)
	);
	const index = terrainContour(
		height,
		contourInterval * defaults.stageIndexContourStride,
		defaults.stageIndexContourRadiusPx,
		defaults.stageIndexContourDotSpacingPx
	).mul(
		palette.dark.mul(defaults.stageDarkIndexContourInkShift).add(defaults.stageIndexContourInk)
	);
	return mix(paper, palette.ink, minor.max(index).mul(palette.hull.oneMinus()));
}

export function displaceTerrain(
	mesh: Mesh<BufferGeometry, MeshBasicNodeMaterial>,
	atlas: ReturnType<typeof projectTerrainField>,
	warped: boolean
) {
	const position = warped ? warpedPosition() : positionGeometry;
	const vertex = vec3(position.xy, atlas.elevation);
	mesh.material.positionNode = vertex;
	// These derivatives are from the displaced triangles, including horizontal warp.
	mesh.material.normalNode = normalFlat;
	const flush = (renderer: unknown) => atlas.flush(renderer as WebGPURenderer);
	mesh.onBeforeRender = flush;
	const sphere = (mesh.geometry.boundingSphere ??= new Sphere());
	let castPositions = new Float32Array();
	return {
		flush,
		vertex,
		get castPositions() {
			return castPositions;
		},
		update(drawable: Drawable, bounds: Box3) {
			atlas.blend.value = terrainBlend(drawable.terrainField?.displacement?.blend);
			atlas.scale.value = Math.fround(drawable.heightScale ?? one);
			const { window, base, epoch, blend, scale } = atlas.elevationSnapshot();
			const elevation = fieldElevation(
				window,
				(data, i) => DataUtils.fromHalfFloat(data[i]),
				base,
				epoch,
				blend,
				scale
			);
			const readVertex = terrainVertexSampler(mesh.geometry, readPartWarp(mesh), elevation);
			mesh.getVertexPosition = readVertex;
			const box = mesh.geometry.boundingBox;
			if (!box) return;
			castPositions = sampleTerrainCast(mesh.geometry, box, readVertex);
			box.getBoundingSphere(sphere);
			bounds.copy(box);
		}
	};
}

type TerrainWindow = Pick<TerrainField, 'width' | 'depth' | 'columns' | 'rows'>;
const zero = /* Exact arithmetic: first index or disabled blend. */ 0;
const one = /* Exact arithmetic: unit interval and adjacent indices. */ 1;
const half = /* Exact arithmetic: half the frame width. */ 0.5;
const channels = /* Exact arithmetic: RGBA channels per texel. */ 4;

function terrainBlend(amount: number | undefined) {
	return Math.fround(Math.max(zero, Math.min(one, amount ?? zero)));
}

function interpolate(a: number, b: number, t: number) {
	return a * (one - t) + b * t;
}

function bilinearHeight(
	field: TerrainWindow,
	read: (index: number) => number,
	x: number,
	y: number
) {
	const { columns, rows, width, depth } = field;
	const lastX = columns - one;
	const lastY = rows - one;
	const column = Math.max(zero, Math.min(lastX, (x / width + half) * lastX));
	const row = Math.max(zero, Math.min(lastY, (y / depth + half) * lastY));
	const left = Math.floor(column);
	const bottom = Math.floor(row);
	const fx = column - left;
	const fy = row - bottom;
	const south = bottom * columns * channels;
	const west = left * channels;
	const first = read(south + west);
	if (fx === zero && fy === zero) return first;
	const right = Math.min(left + one, lastX);
	const top = Math.min(bottom + one, lastY);
	const north = top * columns * channels;
	const east = right * channels;
	return interpolate(
		interpolate(first, read(south + east), fx),
		interpolate(read(north + west), read(north + east), fx),
		fy
	);
}

function fieldElevation<Data>(
	window: TerrainWindow,
	read: (data: Data, index: number) => number,
	base: Data,
	epoch: Data | undefined,
	blend: number,
	scale: number
) {
	const active = epoch && blend === one ? epoch : base;
	const readHeight =
		epoch && blend > zero && blend < one
			? (i: number) => interpolate(read(base, i), read(epoch, i), blend)
			: (i: number) => read(active, i);
	return (x: number, y: number) => Math.fround(bilinearHeight(window, readHeight, x, y) * scale);
}

export function readTerrainElevation(field: TerrainField, x: number, y: number, scale = one) {
	return fieldElevation(
		field,
		(samples, i) => DataUtils.fromHalfFloat(DataUtils.toHalfFloat(samples[i])),
		field.samples,
		field.displacement?.epoch,
		terrainBlend(field.displacement?.blend),
		scale
	)(x, y);
}
