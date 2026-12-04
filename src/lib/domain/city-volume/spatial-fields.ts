import { distance, scaled, sum, type Vec3 } from '../../core/geometry';
import { Random } from '../../core/random';
import { spatialLatticeConfig } from '../../../config/spatial-lattice';
import { bisect, boxPolyhedron, clipPolyhedron, type Polyhedron } from './spatial-polyhedron';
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

export function voronoiField(seed: number) {
	const random = fieldRandom(seed);
	const sites = new Map<string, Vec3>();
	function site(tile: Vec3): Vec3 {
		const key = tile.join(',');
		const known = sites.get(key);
		if (known) return known;
		const stream = random.derive(key);
		const draw = () => stream.number({ min: inset, max: 1 - inset });
		const position = sum(tile, [draw(), draw(), draw()]);
		sites.set(key, position);
		return position;
	}
	const extent = scaled(one, voronoiCoverage);
	// A site farther than two coverage radii cannot share a face.
	const diameter = voronoiCoverage * 2;
	const reach = scaled(one, Math.ceil(diameter));
	const lowerReach = scaled(reach, /* Exact arithmetic: lower reach. */ -1);
	return (tile: Vec3): Polyhedron[] => {
		const center = site(tile);
		const peers: { point: Vec3; separation: number }[] = [];
		for (const position of tiles(sum(tile, lowerReach), sum(tile, reach))) {
			const point = site(position);
			const separation = distance(center, point);
			if (separation > 0 && separation <= diameter) peers.push({ point, separation });
		}
		peers.sort((a, b) => a.separation - b.separation);
		let faces = boxPolyhedron(
			sum(center, scaled(extent, /* Exact arithmetic: lower extent. */ -1)),
			sum(center, extent)
		);
		let radius = voronoiCoverage;
		for (const { point, separation } of peers) {
			if (separation > radius * 2) break;
			const cut = clipPolyhedron(faces, bisect(center, point));
			if (cut === faces) continue;
			faces = cut;
			let farthest = -Infinity;
			for (const face of faces)
				for (const vertex of face) farthest = Math.max(farthest, distance(center, vertex));
			radius = Math.min(voronoiCoverage, farthest);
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
				return boxPolyhedron(min, sum(min, scaled(one, half)));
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
