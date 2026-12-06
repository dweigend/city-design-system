import { measurePolygon, type Bounds3, type Vec2, type Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import type { MeshShape } from '../../core/mesh';
import type { Part } from '../../core/object';
import type {
	SoilColumn,
	SoilStratum,
	SubsurfaceObstacle,
	createTerrainSampler
} from '../../domain/subsurface';
import { clipPlan, readTerrainPieces, validatePlanBounds, type PlanBounds } from './section-plan';

import { isSectionBox, readSectionCutters, subtractSectionWorks } from './section-cuts';

type Sampler = ReturnType<typeof createTerrainSampler>;
type Height = (point: Vec2) => number;
type LayerPart = Part & Readonly<{ stratum: SoilStratum['kind']; shape: MeshShape }>;

function prism(
	id: string,
	layer: SoilStratum,
	ring: readonly Vec2[],
	bottom: Height,
	top: Height
): LayerPart {
	const count = ring.length;
	const positions = [bottom, top].flatMap((height) => ring.flatMap((p) => [...p, height(p)]));
	const indices: number[] = [];
	for (let i = 1; i < count - 1; i++) {
		indices.push(
			/* Exact arithmetic: the fan starts at vertex zero. */ 0,
			i + 1,
			i,
			count,
			count + i,
			count + i + 1
		);
	}
	for (let i = 0; i < count; i++) {
		const next = (i + 1) % count;
		indices.push(i, next, next + count, i, next + count, i + count);
	}
	return { id, slot: layer.slot, stratum: layer.kind, shape: { kind: 'mesh', positions, indices } };
}

function tiles(section: PlanBounds, cuts: readonly Bounds3[]) {
	const [x, y] = section.min;
	const [u, v] = section.max;
	const ordered = (lo: number, hi: number, axis: number) =>
		[
			...new Set([
				lo,
				hi,
				...cuts
					.flatMap(({ min, max }) => [min[axis], max[axis]])
					.filter((value) => value > lo && value < hi)
			])
		].sort((a, b) => a - b);
	const ys = ordered(y, v, /* Exact arithmetic: Y array coordinate. */ 1);
	const xs = ordered(x, u, /* Exact arithmetic: X array coordinate. */ 0);
	return xs.slice(1).flatMap((right, i) =>
		ys.slice(1).map(
			(back, j) =>
				({
					min: [xs[i], ys[j]],
					max: [right, back]
				}) satisfies PlanBounds
		)
	);
}

function visibleBands(tile: PlanBounds, voids: readonly Bounds3[], floorZ: number) {
	const covered = voids.filter(({ min, max }) =>
		tile.min.every((edge, axis) => edge >= min[axis] && tile.max[axis] <= max[axis])
	);
	const bands = [];
	let bottom = floorZ;
	for (const { min, max } of covered.toSorted((a, b) => a.min[2] - b.min[2])) {
		if (min[2] > bottom) bands.push([bottom, min[2]] as const);
		bottom = Math.max(bottom, max[2]);
	}
	return [...bands, [bottom, Infinity] as const];
}

function layerBand(
	id: string,
	layer: SoilStratum,
	ring: readonly Vec2[],
	shift: Height,
	band: readonly [number, number]
) {
	const [low, high] = band;
	const soilTop = (p: Vec2) => layer.topZ + shift(p);
	const soilBottom = (p: Vec2) => layer.bottomZ + shift(p);
	const inside = clipPlan(
		clipPlan(ring, (p) => soilTop(p) - low),
		(p) => high - soilBottom(p)
	);
	if (inside.length < 3 || measurePolygon(inside).area <= 0) return [];
	const bottom = (p: Vec2) => Math.max(low, soilBottom(p));
	const top = (p: Vec2) => Math.min(high, soilTop(p));
	const cuts = [(p: Vec2) => soilBottom(p) - low, (p: Vec2) => soilTop(p) - high];
	const pieces = cuts.reduce<readonly (readonly Vec2[])[]>(
		(pieces, cut) =>
			pieces.flatMap((part) => {
				const values = part.map(cut);
				if (values.every((n) => n >= 0) || values.every((n) => n <= 0)) return [part];
				return [clipPlan(part, cut), clipPlan(part, (p) => -cut(p))];
			}),
		[inside]
	);
	return pieces.map((piece, i) => prism(encodeKey([id, String(i)]), layer, piece, bottom, top));
}

export function buildSoilSection(
	terrain: Sampler,
	column: SoilColumn,
	section: PlanBounds,
	works: readonly SubsurfaceObstacle[] = [],
	floorZ = -Infinity
) {
	validatePlanBounds(section);
	const shift = ([x, y]: Vec2) => terrain.sampleTerrainHeight(x, y) - column.groundZ;
	const voids = works.filter(isSectionBox).map(({ bounds }) => bounds);
	const cutters = readSectionCutters(works.filter((work) => !isSectionBox(work)));
	const parts = tiles(section, voids).flatMap((tile, cell) =>
		readTerrainPieces(terrain, tile).flatMap((piece, run) =>
			column.strata.flatMap((layer) =>
				visibleBands(tile, voids, floorZ).flatMap((band, cut) =>
					layerBand(
						encodeKey([column.address, layer.kind, String(cell), String(run), String(cut)]),
						layer,
						piece,
						shift,
						band
					)
				)
			)
		)
	);
	const cutParts = parts.flatMap((part) =>
		subtractSectionWorks(part.shape, cutters).map((shape, index) =>
			shape === part.shape ? part : { ...part, id: encodeKey([part.id, String(index)]), shape }
		)
	);
	const groundwater = readTerrainPieces(terrain, section).flatMap((piece) => {
		const wet = clipPlan(
			piece,
			([x, y]) => terrain.sampleTerrainHeight(x, y) - column.groundwaterZ
		);
		return wet.length < 3 ? [] : [wet.map(([x, y]): Vec3 => [x, y, column.groundwaterZ])];
	});
	return { plan: section, parts: cutParts, groundwater };
}
