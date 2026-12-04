import { dotProduct, scaled, sum, unitVector, type Vec3 } from '../../core/geometry';
import {
	bisect,
	boxPolyhedron,
	clipPolyhedron,
	orderFace,
	tetrahedron,
	type Polyhedron
} from './spatial-polyhedron';

const origin: Vec3 = /* Exact arithmetic: origin of the unit tile. */ [0, 0, 0];
const axes: readonly Vec3[] = /* Exact arithmetic: Cartesian unit vectors. */ [
	[1, 0, 0],
	[0, 1, 0],
	[0, 0, 1]
];
const signedAxes = axes.flatMap((axis) => [
	axis,
	scaled(axis, /* Exact arithmetic: opposite direction. */ -1)
]);
const endpoints = /* Exact arithmetic: ends of each unit cube axis. */ [0, 1];
const corners: readonly Vec3[] = endpoints.flatMap((x) =>
	endpoints.flatMap((y) => endpoints.map((z): Vec3 => [x, y, z]))
);
const diagonals = corners.map((corner) =>
	sum(
		scaled(corner, /* Exact arithmetic: map the unit interval to the signed interval. */ 2),
		/* Exact arithmetic: negative corner of the centered unit frame. */ [-1, -1, -1]
	)
);
const half = /* Exact arithmetic: half the unit cell dimension. */ 0.5;
const halfCube: Vec3 = [half, half, half];
const parity = ([x, y, z]: Vec3) =>
	Math.abs((x + y + z) % /* Exact arithmetic: parity modulus. */ 2);

function translate(faces: Polyhedron, offset: Vec3): Polyhedron {
	return faces.map((loop) => loop.map((point) => sum(point, offset)));
}

const simplices = axes.flatMap((a) =>
	axes
		.filter((b) => a !== b)
		.map((b) =>
			tetrahedron([
				origin,
				a,
				sum(a, b),
				/* Exact arithmetic: opposite corner of the unit cube. */ [1, 1, 1]
			])
		)
);

export const freudenthal = (tile: Vec3) => simplices.map((solid) => translate(solid, tile));

const octahedron = diagonals.map((normal) =>
	orderFace(
		signedAxes.filter((point) => dotProduct(point, normal) === 1),
		unitVector(normal)
	)
);
const octetTetrahedra = endpoints.map((index) =>
	tetrahedron(corners.filter((corner) => parity(corner) === index))
);

/** The even-coordinate-sum sites define an FCC point set. Its Delaunay cells are
 * one regular tetrahedron per unit cube and one octahedron per odd site. */
export function octet(tile: Vec3): Polyhedron[] {
	const odd = parity(tile);
	const simplex = translate(octetTetrahedra[odd], tile);
	return odd ? [simplex, translate(octahedron, tile)] : [simplex];
}

function crystal(neighbors: readonly Vec3[]) {
	return neighbors.reduce<Polyhedron>(
		(faces, peer) => clipPolyhedron(faces, bisect(origin, peer)),
		boxPolyhedron(
			/* Exact arithmetic: enclosing cube's minimum corner. */ [-1, -1, -1],
			/* Exact arithmetic: enclosing cube's maximum corner. */ [1, 1, 1]
		)
	);
}

const kelvinCell = crystal([...signedAxes, ...diagonals.map((point) => scaled(point, half))]);
const rhombicCell = crystal(
	signedAxes.flatMap((a, i) =>
		signedAxes
			.slice(i + 1)
			.filter((b) => dotProduct(a, b) === 0)
			.map((b) => sum(a, b))
	)
);

export const bcc = (tile: Vec3) => [
	translate(kelvinCell, tile),
	translate(kelvinCell, sum(tile, halfCube))
];

export const fcc = (tile: Vec3) => (parity(tile) ? [] : [translate(rhombicCell, tile)]);
