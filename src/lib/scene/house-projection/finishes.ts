import { encodeKey } from '../../core/ref';
import { type Vec3 } from '../../core/geometry';
import { createPackedMesh } from '../../core/object';
import { readLevelDetail, type SurfaceLevel } from '../../domain/material';
import type { FinishOverride } from '../../domain/sandbox-document';
import { readModelSurface, shapeArrays, type Drawable } from '../surface';

type StoreyBand = Readonly<{ datumIndex: number; bottomZ: number; topZ: number }>;
type ResolvedFinish = FinishOverride & Readonly<{ band?: StoreyBand }>;
type BandedFinish = FinishOverride & Readonly<{ band: StoreyBand }>;

function readAddressedPartId(drawableId: string, prefix: string): string | undefined {
	if (!drawableId.startsWith(prefix)) return drawableId.split('/cladding/')[0];
	try {
		const parsed: unknown = JSON.parse(
			decodeURIComponent(drawableId.slice(prefix.length).split('/')[0])
		);
		return Array.isArray(parsed) && typeof parsed[0] === 'string' ? parsed[0] : undefined;
	} catch {
		return undefined;
	}
}

const xyz = /* Exact arithmetic: XYZ components per vertex. */ 3;

function intersectZ(a: Vec3, b: Vec3, z: number): Vec3 {
	const t = (z - a[2]) / (b[2] - a[2]);
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z];
}

function clipAtZ(loop: readonly Vec3[], z: number, keepAbove: boolean) {
	const inside = ([, , height]: Vec3) => (keepAbove ? height >= z : height <= z);
	return loop.flatMap((point, index) => {
		const previous = loop[(index + loop.length - 1) % loop.length];
		const crosses = inside(previous) !== inside(point);
		const cut = crosses && previous[2] !== z && point[2] !== z;
		return [...(cut ? [intersectZ(previous, point, z)] : []), ...(inside(point) ? [point] : [])];
	});
}

function readBandShape(
	{ positions, indices }: ReturnType<typeof shapeArrays>,
	bottomZ: number,
	topZ: number
) {
	const clippedPositions: number[] = [];
	const clippedIndices: number[] = [];
	const point = (index: number): Vec3 => [
		positions[index * xyz],
		positions[index * xyz + 1],
		positions[index * xyz + 2]
	];
	for (let i = 0; i < indices.length; i += xyz) {
		const triangle = [point(indices[i]), point(indices[i + 1]), point(indices[i + 2])];
		const heights = triangle.map((vertex) => vertex[2]);
		const low = Math.min(...heights);
		const high = Math.max(...heights);
		if (low >= topZ || high < bottomZ || (low < high && high === bottomZ)) continue;
		const loop = clipAtZ(clipAtZ(triangle, bottomZ, true), topZ, false);
		if (loop.length < xyz) continue;
		const first = clippedPositions.length / xyz;
		for (const vertex of loop) clippedPositions.push(...vertex);
		for (let j = 1; j + 1 < loop.length; j++) clippedIndices.push(first, first + j, first + j + 1);
	}
	if (clippedIndices.length)
		return createPackedMesh({
			positions: Float64Array.from(clippedPositions),
			indices: Uint32Array.from(clippedIndices)
		});
}

function readBandStrokes(segments: readonly number[], bottomZ: number, topZ: number) {
	const clipped: number[] = [];
	for (let i = 0; i < segments.length; i += xyz * 2) {
		const first: Vec3 = [segments[i], segments[i + 1], segments[i + 2]];
		const second: Vec3 = [segments[i + 3], segments[i + 4], segments[i + 5]];
		const [low, high] = first[2] <= second[2] ? [first, second] : [second, first];
		if (low[2] >= topZ || high[2] < bottomZ || (low[2] < high[2] && high[2] === bottomZ)) continue;
		clipped.push(
			...(low[2] < bottomZ ? intersectZ(low, high, bottomZ) : low),
			...(high[2] > topZ ? intersectZ(low, high, topZ) : high)
		);
	}
	return clipped;
}

function paint(drawable: Drawable, finish: FinishOverride, grain: boolean): Drawable {
	return {
		...drawable,
		grain: undefined,
		opacity: undefined,
		flat: undefined,
		fillAlpha: undefined,
		hatch: undefined,
		occlude: undefined,
		...readModelSurface(finish, 'normal', grain)
	};
}

function paintBands(drawable: Drawable, finishes: readonly BandedFinish[], grain: boolean) {
	const arrays = shapeArrays(drawable.shape);
	const pieces: Drawable[] = [];
	const append = (id: string, bottomZ: number, topZ: number, finish?: FinishOverride) => {
		const shape = readBandShape(arrays, bottomZ, topZ);
		if (!shape) return;
		const piece = {
			...drawable,
			id: `${drawable.id}/${id}`,
			shape,
			...(drawable.strokeSegments && {
				strokeSegments: readBandStrokes(drawable.strokeSegments, bottomZ, topZ)
			})
		};
		pieces.push(finish ? paint(piece, finish, grain) : piece);
	};
	let cursor = -Infinity;
	for (const finish of finishes) {
		const { datumIndex, bottomZ, topZ } = finish.band;
		if (cursor < bottomZ) append(`below-datum/${datumIndex}`, cursor, bottomZ);
		append(`datum/${datumIndex}`, bottomZ, topZ, finish);
		cursor = topZ;
	}
	append('above-painted-storeys', cursor, Infinity);
	return pieces;
}

/** Paints addressed parts, clipping legacy wall overrides to their original storey bands. */
export function paintHouseFinishes(
	drawables: readonly Drawable[],
	houseId: string,
	overrides: readonly ResolvedFinish[],
	level: SurfaceLevel
): readonly Drawable[] {
	if (!overrides.length) return drawables;
	const byKey = new Map<string, FinishOverride>();
	const byBand = new Map<string, Map<number, BandedFinish>>();
	for (const finish of overrides) {
		const { band } = finish;
		if (!band) {
			byKey.set(finish.ref.key, finish);
			continue;
		}
		const bands = byBand.get(finish.ref.key) ?? new Map<number, BandedFinish>();
		bands.set(band.datumIndex, { ...finish, band });
		byBand.set(finish.ref.key, bands);
	}
	const prefix = houseId + '/';
	const { grain } = readLevelDetail(level);
	return drawables.flatMap((drawable) => {
		if (drawable.finish === 'line' || drawable.fillVisible === false) return drawable;
		const partId = readAddressedPartId(drawable.id, prefix);
		if (!partId) return drawable;
		const key = encodeKey([houseId, partId]);
		const finish = byKey.get(key);
		if (finish) return paint(drawable, finish, grain);
		const bands = byBand.get(key);
		if (!bands) return drawable;
		return paintBands(
			drawable,
			[...bands.values()].sort((a, b) => a.band.bottomZ - b.band.bottomZ),
			grain
		);
	});
}
