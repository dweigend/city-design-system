import {
	isSimpleRing,
	length,
	measureOffsetDot,
	readLoopAreaVector,
	scaled,
	sum,
	unitVector,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { defaults } from '../../../config/address-space';

const originVector: Vec3 = /* Exact arithmetic: the vector sum identity. */ [0, 0, 0];
const turnStep = /* Exact arithmetic: the third corner of a turn. */ 2;

/** Newell unit normal of a loop, in its given winding. A degenerate loop throws. */
export function readLoopNormal(loop: readonly Vec3[]): Vec3 {
	return unitVector(readLoopAreaVector(loop));
}

/** Vertex mean of a loop in meters. */
export function readLoopCenter(loop: readonly Vec3[]): Vec3 {
	return scaled(
		loop.reduce<Vec3>((total, point) => sum(total, point), originVector),
		1 / loop.length
	);
}

export type Triangle = readonly [number, number, number];

function anchor(loop: readonly Vec3[], vertices: readonly string[]) {
	let least = 0;
	let point = loop[least];
	for (let i = 1; i < loop.length; i++) {
		const current = loop[i];
		if (
			current[0] < point[0] ||
			(current[0] === point[0] &&
				(current[1] < point[1] ||
					(current[1] === point[1] &&
						(current[2] < point[2] || (current[2] === point[2] && vertices[i] < vertices[least])))))
		) {
			least = i;
			point = current;
		}
	}
	return least;
}

function triangleTurn(loop: readonly Vec3[], normal: Vec3, a: number, b: number, c: number) {
	const origin = loop[a];
	const u = loop[b];
	const v = loop[c];
	const ux = u[0] - origin[0],
		uy = u[1] - origin[1],
		uz = u[2] - origin[2];
	const vx = v[0] - origin[0],
		vy = v[1] - origin[1],
		vz = v[2] - origin[2];
	return (
		normal[0] * (uy * vz - uz * vy) +
		normal[1] * (uz * vx - ux * vz) +
		normal[2] * (ux * vy - uy * vx)
	);
}

function triangulate(
	vertices: readonly string[],
	loop: readonly Vec3[],
	normal: Vec3,
	convex: boolean
) {
	const start = anchor(loop, vertices);
	const triangle = (a: number, b: number, c: number): Triangle => [a, b, c];
	const positive = (a: number, b: number, c: number) =>
		triangleTurn(loop, normal, a, b, c) > defaults.faceTurnToleranceM2;
	const n = vertices.length;
	if (n === /* Exact arithmetic: a triangle has three vertices. */ 3) {
		const b = (start + 1) % n;
		const c = (start + turnStep) % n;
		return positive(start, b, c) ? [triangle(start, b, c)] : undefined;
	}
	const order = vertices.map((_, i) => (start + i) % vertices.length);
	if (convex) {
		const fan: Triangle[] = [];
		for (let i = 1; i < order.length - 1; i++) {
			const b = order[i];
			const c = order[i + 1];
			if (!positive(start, b, c)) break;
			fan.push(triangle(start, b, c));
		}
		if (fan.length === order.length - turnStep) return fan;
	}
	const isEar = (a: number, b: number, c: number) =>
		positive(a, b, c) &&
		!order.some(
			(p) =>
				p !== a &&
				p !== b &&
				p !== c &&
				[
					[a, b],
					[b, c],
					[c, a]
				].every(([u, v]) => triangleTurn(loop, normal, u, v, p) >= -defaults.faceTurnToleranceM2)
		);

	// Clip the same ear from either orientation, including faces with split straight edges.
	const triangles: Triangle[] = [];
	while (order.length > 3) {
		let ear = -1;
		for (const [i, b] of order.entries()) {
			const a = order.at(i - 1) as number;
			const c = order[(i + 1) % order.length];
			if (ear >= 0 && vertices[b] > vertices[order[ear]]) continue;
			if (isEar(a, b, c)) ear = i;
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

function projectionAxis([nx, ny, nz]: Vec3) {
	const [x, y, z] = [Math.abs(nx), Math.abs(ny), Math.abs(nz)];
	return x >= y && x >= z ? 'x' : y >= z ? 'y' : 'z';
}

export type ProjectionAxis = ReturnType<typeof projectionAxis>;

function simpleProjection(loop: readonly Vec3[], axis: ProjectionAxis) {
	const project =
		axis === 'x'
			? (point: Vec3): Vec2 => [point[1], point[2]]
			: axis === 'y'
				? (point: Vec3): Vec2 => [point[0], point[2]]
				: (point: Vec3): Vec2 => [point[0], point[1]];
	return isSimpleRing(loop.map(project));
}

/** Reads the geometry of a cyclic face with a shared triangulation. */
export function readFaceGeometry(
	vertices: readonly string[],
	loop: readonly Vec3[],
	{
		validatedProjection,
		docking = true
	}: { validatedProjection?: ProjectionAxis; docking?: boolean } = {}
) {
	const area = readLoopAreaVector(loop);
	if (
		Math.max(Math.abs(area[0]), Math.abs(area[1]), Math.abs(area[2])) <=
			defaults.faceTurnToleranceM2 &&
		length(area) <= defaults.faceTurnToleranceM2
	)
		return undefined;
	const normal = unitVector(area);
	const axis = projectionAxis(normal);
	if (axis !== validatedProjection && !simpleProjection(loop, axis)) return undefined;
	const convex =
		(!docking && loop.length === 3) ||
		loop.every(
			(_, i) =>
				triangleTurn(loop, normal, i, (i + 1) % loop.length, (i + turnStep) % loop.length) >=
				-defaults.faceTurnToleranceM2
		);
	const planar =
		docking &&
		convex &&
		loop.every(
			(point) =>
				Math.abs(measureOffsetDot(normal, loop[0], point)) <= defaults.facePlanarityToleranceM
		);
	const triangles = triangulate(vertices, loop, normal, convex);
	if (!triangles) return undefined;
	return {
		axis,
		normal,
		triangles,
		dockable: convex && planar
	} as const;
}
