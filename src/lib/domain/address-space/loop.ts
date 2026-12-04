import {
	crossProduct,
	displacement,
	dotProduct,
	isSimpleRing,
	length,
	scaled,
	sum,
	unitVector,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { defaults } from '../../../config/address-space';

const originVector: Vec3 = /* Exact arithmetic: the vector sum identity. */ [0, 0, 0];
const turnStep = /* Exact arithmetic: the third corner of a turn. */ 2;

function areaVector(loop: readonly Vec3[]): Vec3 {
	const origin = loop[0];
	return loop.reduce<Vec3>(
		(total, point, i) =>
			sum(
				total,
				crossProduct(displacement(origin, point), displacement(origin, loop[(i + 1) % loop.length]))
			),
		originVector
	);
}

/** Newell unit normal of a loop, in its given winding. A degenerate loop throws. */
export function readLoopNormal(loop: readonly Vec3[]): Vec3 {
	return unitVector(areaVector(loop));
}

/** Vertex mean of a loop in meters. */
export function readLoopCentre(loop: readonly Vec3[]): Vec3 {
	return scaled(
		loop.reduce<Vec3>((total, point) => sum(total, point), originVector),
		1 / loop.length
	);
}

type Triangle = readonly [string, string, string];

function anchor(loop: readonly Vec3[], vertices: readonly string[]) {
	return loop.reduce((least, [x, y, z], i) => {
		const [a, b, c] = loop[least];
		return x < a ||
			(x === a && (y < b || (y === b && (z < c || (z === c && vertices[i] < vertices[least])))))
			? i
			: least;
	}, 0);
}

function triangleTurn(loop: readonly Vec3[], normal: Vec3, a: number, b: number, c: number) {
	return dotProduct(
		normal,
		crossProduct(displacement(loop[a], loop[b]), displacement(loop[a], loop[c]))
	);
}

function triangulate(
	vertices: readonly string[],
	loop: readonly Vec3[],
	normal: Vec3,
	convex: boolean
) {
	const start = anchor(loop, vertices);
	const order = vertices.map((_, i) => (start + i) % vertices.length);
	const triangle = (a: number, b: number, c: number): Triangle =>
		Object.freeze([vertices[a], vertices[b], vertices[c]]);
	const fan = order.slice(1, -1).map((b, i) => [start, b, order[i + 2]] as const);
	const positive = (a: number, b: number, c: number) =>
		triangleTurn(loop, normal, a, b, c) > defaults.faceTurnToleranceM2;
	if (convex && fan.every(([a, b, c]) => positive(a, b, c)))
		return fan.map(([a, b, c]) => triangle(a, b, c));

	// Clip the same ear from either orientation, including faces with split straight edges.
	const triangles: Triangle[] = [];
	while (order.length > 3) {
		let ear = -1;
		for (const [i, b] of order.entries()) {
			const a = order.at(i - 1) as number;
			const c = order[(i + 1) % order.length];
			if (!positive(a, b, c) || (ear >= 0 && vertices[b] > vertices[order[ear]])) continue;
			if (
				order.some(
					(p) =>
						p !== a &&
						p !== b &&
						p !== c &&
						[
							[a, b],
							[b, c],
							[c, a]
						].every(
							([u, v]) => triangleTurn(loop, normal, u, v, p) >= -defaults.faceTurnToleranceM2
						)
				)
			)
				continue;
			ear = i;
		}
		if (ear < 0) return undefined;
		triangles.push(
			triangle(order.at(ear - 1) as number, order[ear], order[(ear + 1) % order.length])
		);
		order.splice(ear, 1);
	}
	const [a, b, c] = order;
	if (!positive(a, b, c)) return undefined;
	triangles.push(triangle(a, b, c));
	return triangles;
}

function simpleProjection(loop: readonly Vec3[], [nx, ny, nz]: Vec3) {
	const [x, y, z] = [Math.abs(nx), Math.abs(ny), Math.abs(nz)];
	const project =
		x >= y && x >= z
			? ([, v, w]: Vec3): Vec2 => [v, w]
			: y >= z
				? ([u, , w]: Vec3): Vec2 => [u, w]
				: ([u, v]: Vec3): Vec2 => [u, v];
	return isSimpleRing(loop.map(project));
}

/** Reads the geometry of a cyclic face with a shared triangulation. */
export function readFaceGeometry(vertices: readonly string[], loop: readonly Vec3[]) {
	const area = areaVector(loop);
	if (length(area) <= defaults.faceTurnToleranceM2) return undefined;
	const normal = unitVector(area);
	if (!simpleProjection(loop, normal)) return undefined;
	const convex = loop.every(
		(_, i) =>
			triangleTurn(loop, normal, i, (i + 1) % loop.length, (i + turnStep) % loop.length) >=
			-defaults.faceTurnToleranceM2
	);
	const planar = loop.every(
		(point) =>
			Math.abs(dotProduct(normal, displacement(loop[0], point))) <= defaults.facePlanarityToleranceM
	);
	const triangles = triangulate(vertices, loop, normal, convex);
	if (!triangles) return undefined;
	return {
		normal: Object.freeze(normal),
		triangles: Object.freeze(triangles),
		dockable: convex && planar
	};
}
