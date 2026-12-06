import {
	displacement,
	interpolation,
	scaled,
	sum,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import type { TerrainSampler } from './terrain';

type Side = 'above' | 'below';

export function readTerrainSpanClearance(
	terrain: TerrainSampler,
	a: Vec3,
	b: Vec3,
	side: Side,
	clearanceM: number
) {
	const pa: Vec2 = [a[0], a[1]];
	const pb: Vec2 = [b[0], b[1]];
	const clear = ([x, y, z]: Vec3) =>
		readTerrainBoundClearance(
			side,
			z,
			terrain.sampleTerrainHeight(x, y),
			clearanceM - Math.sqrt(Number.EPSILON)
		);
	if (!clear(a) || !clear(b)) return false;
	return terrain.readTerrainBreaks([pa, pb]).every((split) => {
		const start = split(pa);
		const end = split(pb);
		if (start * end >= 0) return true;
		return clear(interpolation(a, b, start / (start - end)));
	});
}

export function readGroundClearance(
	terrain: TerrainSampler,
	a: Vec3,
	b: Vec3,
	roofOffsetM: number
) {
	return readTerrainSpanClearance(terrain, a, b, 'below', roofOffsetM);
}

export function readTerrainBoundClearance(
	side: Side,
	spanEdgeZ: number,
	terrainBoundZ: number,
	clearanceM: number
) {
	return side === 'above'
		? spanEdgeZ - terrainBoundZ >= clearanceM
		: terrainBoundZ - spanEdgeZ >= clearanceM;
}

function readCrossings(
	terrain: TerrainSampler,
	[a, b, , d]: readonly Vec3[],
	check: (point: Vec3) => boolean
) {
	const project = ([x, y]: Vec3): Vec2 => [x, y];
	const pa = project(a);
	const u = displacement(a, b);
	const v = displacement(a, d);
	const lines = terrain
		.readTerrainBreaks([pa, project(b), project(d), project(sum(b, v))])
		.map((split) => {
			const start = split(pa);
			return { start, du: split(project(b)) - start, dv: split(project(d)) - start };
		});
	return lines.every(({ start, du, dv }, index) =>
		lines.slice(index + 1).every((other) => {
			const det = du * other.dv - dv * other.du;
			if (det === 0) return true;
			const along = (dv * other.start - start * other.dv) / det;
			const across = (start * other.du - du * other.start) / det;
			if (!inUnitInterval(along) || !inUnitInterval(across)) return true;
			return check(sum(a, sum(scaled(u, along), scaled(v, across))));
		})
	);
}

const inUnitInterval = (value: number) => value > 0 && value < 1;

function readClearCorridorRing(
	terrain: TerrainSampler,
	ring: readonly Vec3[],
	side: Side,
	clearanceM: number
) {
	const clear = (a: Vec3, b: Vec3) => readTerrainSpanClearance(terrain, a, b, side, clearanceM);
	return (
		ring.every((a, i) => clear(a, ring[(i + 1) % ring.length])) &&
		readCrossings(terrain, ring, (point) => clear(point, point))
	);
}

export function readTerrainCorridorClearance(
	terrain: TerrainSampler,
	a: Vec3,
	b: Vec3,
	side: Side,
	clearanceM: number,
	halfWidthM: number
) {
	if (!halfWidthM) return readTerrainSpanClearance(terrain, a, b, side, clearanceM);
	const [dx, dy] = displacement(a, b);
	const span = Math.hypot(dx, dy);
	if (!span) {
		const [x, y] = a;
		const z = side === 'above' ? Math.min(a[2], b[2]) : Math.max(a[2], b[2]);
		return readClearCorridorRing(
			terrain,
			[
				[x - halfWidthM, y - halfWidthM, z],
				[x + halfWidthM, y - halfWidthM, z],
				[x + halfWidthM, y + halfWidthM, z],
				[x - halfWidthM, y + halfWidthM, z]
			],
			side,
			clearanceM
		);
	}
	const x = (-dy / span) * halfWidthM;
	const y = (dx / span) * halfWidthM;
	return readClearCorridorRing(
		terrain,
		[
			[a[0] + x, a[1] + y, a[2]],
			[b[0] + x, b[1] + y, b[2]],
			[b[0] - x, b[1] - y, b[2]],
			[a[0] - x, a[1] - y, a[2]]
		],
		side,
		clearanceM
	);
}
