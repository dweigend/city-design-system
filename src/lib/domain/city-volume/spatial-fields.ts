import { distance, scaled, sum, type Bounds3, type Vec3 } from '../../core/geometry';
import { Random } from '../../core/random';
import { spatialLatticeConfig } from '../../../config/spatial-lattice';
import { bisect, buildBoxPolyhedron, clipPolyhedron, type Polyhedron } from './spatial-polyhedron';
import { prismFaces } from './solid';

const one: Vec3 = /* Exact arithmetic: unit cube diagonal. */ [1, 1, 1];
const axes = /* Exact arithmetic: XYZ component indices. */ [0, 1, 2] as const;
const signs = /* Exact arithmetic: opposite outward directions. */ [-1, 1] as const;

/** Enumerates tiles between two inclusive integer bounds, in coordinate order. */
export function* tiles([x, y, z]: Vec3, [u, v, w]: Vec3): Iterable<Vec3> {
	for (let i = x; i <= u; i++)
		for (let j = y; j <= v; j++) for (let k = z; k <= w; k++) yield [i, j, k];
}

function fieldRandom(seed: number) {
	if (!Number.isInteger(seed)) throw new RangeError('Expected an unsigned spatial seed');
	return Random.create({ seed });
}

const inset = spatialLatticeConfig.voronoiSiteInset;
// Every location is within this distance of the site in its own tile.
export const voronoiCoverage = Math.sqrt(axes.length) * (1 - inset);

function readEnvelope(faces: Polyhedron, center: Vec3) {
	const vertices = new Set<Vec3>();
	const min: [number, number, number] = [Infinity, Infinity, Infinity];
	const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
	let farthest = 0;
	// Leave approximate squared distances within rounding range to the hypot
	// comparison. The radius used by the early stop remains the exact old radius.
	const guard = 1 - Number.EPSILON * /* Exact arithmetic: bound for products and additions. */ 8;
	let bound = 0;
	for (const face of faces) {
		for (const point of face) {
			if (vertices.has(point)) continue;
			vertices.add(point);
			min[0] = Math.min(min[0], point[0]);
			min[1] = Math.min(min[1], point[1]);
			min[2] = Math.min(min[2], point[2]);
			max[0] = Math.max(max[0], point[0]);
			max[1] = Math.max(max[1], point[1]);
			max[2] = Math.max(max[2], point[2]);
			const x = point[0] - center[0];
			const y = point[1] - center[1];
			const z = point[2] - center[2];
			if (x * x + y * y + z * z >= bound) {
				farthest = Math.max(farthest, Math.hypot(x, y, z));
				bound = farthest * farthest * guard;
			}
		}
	}
	const extent: Bounds3 = { min, max };
	return { vertices, extent, farthest };
}

function siteOffset(tile: number, center: number) {
	return Math.max(tile + inset - center, center - (tile + (1 - inset)), 0);
}

export function voronoiField(seed: number) {
	const random = fieldRandom(seed);
	const sites = new Map<number, Map<number, Map<number, Vec3>>>();
	function site(x: number, y: number, z: number): Vec3 {
		let columns = sites.get(x);
		if (!columns) sites.set(x, (columns = new Map<number, Map<number, Vec3>>()));
		let heights = columns.get(y);
		if (!heights) columns.set(y, (heights = new Map<number, Vec3>()));
		const known = heights.get(z);
		if (known) return known;
		const stream = random.derive(`${x},${y},${z}`);
		const draw = () => stream.number({ min: inset, max: 1 - inset });
		const position: Vec3 = [x + draw(), y + draw(), z + draw()];
		heights.set(z, position);
		return position;
	}
	const extent = scaled(one, voronoiCoverage);
	// A site farther than two coverage radii cannot share a face.
	const diameter = voronoiCoverage * 2;
	const reach = Math.ceil(diameter);
	// The inset box bounds all three seeded draws. A tolerance margin leaves borderline
	// distances to the original hypot predicate and keeps the original peer order.
	const safeDiameter = diameter + spatialLatticeConfig.intersectionTolerance;
	const radiusSquared = safeDiameter * safeDiameter;
	return ([x, y, z]: Vec3): Polyhedron[] => {
		const center = site(x, y, z);
		const peers: { point: Vec3; separation: number }[] = [];
		for (let i = x - reach; i <= x + reach; i++) {
			const dx = siteOffset(i, center[0]);
			for (let j = y - reach; j <= y + reach; j++) {
				const dy = siteOffset(j, center[1]);
				const radial = dx * dx + dy * dy;
				if (radial > radiusSquared) continue;
				for (let k = z - reach; k <= z + reach; k++) {
					const dz = siteOffset(k, center[2]);
					if (radial + dz * dz > radiusSquared) continue;
					const point = site(i, j, k);
					const separation = distance(center, point);
					if (separation > 0 && separation <= diameter) peers.push({ point, separation });
				}
			}
		}
		peers.sort((a, b) => a.separation - b.separation);
		let faces = buildBoxPolyhedron(
			sum(center, scaled(extent, /* Exact arithmetic: lower extent. */ -1)),
			sum(center, extent)
		);
		let envelope = readEnvelope(faces, center);
		const faceAreas = new WeakMap<readonly Vec3[], boolean>();
		let radius = voronoiCoverage;
		for (const { point, separation } of peers) {
			if (separation > radius * 2) break;
			const cut = clipPolyhedron(
				faces,
				bisect(center, point),
				envelope.extent,
				envelope.vertices,
				faceAreas
			);
			if (cut === faces) continue;
			faces = cut;
			envelope = readEnvelope(faces, center);
			radius = Math.min(voronoiCoverage, envelope.farthest);
		}
		return [faces];
	};
}

const half = /* Exact arithmetic: midpoint of a unit edge. */ 0.5;
const sqrtThree = Math.sqrt(/* Exact arithmetic: equilateral triangle height. */ 3);
export const hexColumnStep = sqrtThree / 2;
const hexCorners = /* Exact arithmetic: vertices of a regular unit hexagon. */ [
	[1, 0],
	[half, hexColumnStep],
	[-half, hexColumnStep],
	[-1, 0],
	[-half, -hexColumnStep],
	[half, -hexColumnStep]
] as const;
export const hexRadius = 1 / sqrtThree;

export function hexPrism([x, y, z]: Vec3): Polyhedron[] {
	const ring = (height: number) =>
		hexCorners.map(([u, v]): Vec3 => [
			x * hexColumnStep + u * hexRadius,
			y + Math.abs(x % /* Exact arithmetic: alternating columns. */ 2) * half + v * hexRadius,
			height
		]);
	return [prismFaces(ring(z), ring(z + 1))];
}

type Axis = (typeof axes)[number];

function rectangle(
	origin: Vec3,
	axis: Axis,
	sign: (typeof signs)[number],
	{ size, splitEdges = false }: { size: number; splitEdges?: boolean }
): readonly Vec3[] {
	const u = (axis + 1) % axes.length;
	const v = (axis + /* Exact arithmetic: second cyclic axis offset. */ 2) % axes.length;
	const corners = /* Exact arithmetic: corners of a unit square in CCW order. */ [
		[0, 0],
		[1, 0],
		[1, 1],
		[0, 1]
	];
	const offsets = splitEdges
		? corners.flatMap(([a, b], i) => {
				const [c, d] = corners[(i + 1) % corners.length];
				return [
					[a, b],
					[(a + c) / 2, (b + d) / 2]
				];
			})
		: corners;
	const loop = offsets.map(([a, b]): Vec3 => {
		const delta = /* Exact arithmetic: initial zero offset. */ [0, 0, 0];
		delta[u] = a * size;
		delta[v] = b * size;
		return [origin[0] + delta[0], origin[1] + delta[1], origin[2] + delta[2]];
	});
	return sign > 0 ? loop : loop.reverse();
}

const offsets = /* Exact arithmetic: low and middle child origins. */ [0, half] as const;
const children = offsets.flatMap((x) =>
	offsets.flatMap((y) => offsets.map((z): Vec3 => [x, y, z]))
);

export function octreeField(seed: number) {
	const random = fieldRandom(seed);
	const refined = (tile: Vec3) =>
		random.derive(tile.join(',')).number() < spatialLatticeConfig.octreeRefinementShare;
	return (tile: Vec3): Polyhedron[] => {
		if (refined(tile))
			return children.map((offset) => {
				const min = sum(tile, offset);
				return buildBoxPolyhedron(min, sum(min, scaled(one, half)));
			});
		const coarse = axes.flatMap((axis) =>
			signs.flatMap((sign) => {
				const step: Vec3 = [
					axis === 0 ? sign : 0,
					axis === 1 ? sign : 0,
					axis === /* Exact arithmetic: Z axis index. */ 2 ? sign : 0
				];
				const side = sum(tile, scaled(step, Math.max(0, sign)));
				if (!refined(sum(tile, step)))
					return [
						rectangle(side, axis, sign, {
							size: /* Exact arithmetic: coarse leaf edge length. */ 1,
							splitEdges: true
						})
					];
				return children
					.filter((point) => point[axis] === 0)
					.map((point) => rectangle(sum(side, point), axis, sign, { size: half }));
			})
		);
		return [coarse];
	};
}
