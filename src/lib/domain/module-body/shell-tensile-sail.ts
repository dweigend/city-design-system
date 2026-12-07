import { defaults, settings } from '../../../config/module-body';
import {
	crossProduct,
	displacement,
	dotProduct,
	interpolation,
	length,
	scaled,
	sum,
	unitVector,
	type Vec3
} from '../../core/geometry';
import { createMeshObject, mesh, squareSegment, type MeshShape } from '../../core/mesh';
import type { PlaceableObject } from '../../core/object';
import {
	clipFraction,
	spanM,
	validateGrips,
	validateMeshTriangles,
	type ShellGrip
} from './shell-grips';

const midpoint = /* Exact arithmetic: halfway along a parametric edge. */ 0.5;
const cornerCount = /* Exact arithmetic: one corner per side of a quadrilateral. */ 4;
const parameterStart = /* Exact arithmetic: boundary parameter at the start. */ 0;
const parameterEnd = /* Exact arithmetic: boundary parameter at the end. */ 1;
const halves = /* Exact arithmetic: a symmetric boundary has two halves. */ 2;

type Corners<T> = readonly [T, T, T, T];

export type TensileSailSpec = Readonly<{
	id: string;
	corners: Corners<ShellGrip>;
	edgeGrips?: Corners<ShellGrip | undefined>;
	subdivisions?: number;
	sagRatio?: number;
	tensionRatio?: number;
}>;

function normalOf([first, second, third, fourth]: Corners<Vec3>) {
	const normal = unitVector(crossProduct(displacement(first, third), displacement(second, fourth)));
	if (!normal.every(Number.isFinite)) throw new RangeError('Expected finite patch normal');
	return normal;
}

function createEdges(
	points: Corners<Vec3>,
	normal: Vec3,
	midpoints?: Corners<ShellGrip | undefined>
) {
	return points.map((from, index) => {
		const to = points[(index + 1) % points.length];
		const after = points[(index + 2) % points.length];
		const span = spanM(from, to);
		const turn = dotProduct(crossProduct(displacement(from, to), displacement(to, after)), normal);
		if (!Number.isFinite(turn) || turn <= span * defaults.shellGripToleranceM)
			throw new RangeError('Patch grips must project to a strictly convex ring');
		const grip = midpoints?.[index];
		const offset = grip
			? displacement(interpolation(from, to, midpoint), grip.position)
			: undefined;
		if (offset && !(length(crossProduct(offset, normal)) <= defaults.shellGripToleranceM))
			throw new RangeError('Edge grip must project to its edge midpoint');
		return { span, offset };
	});
}

function bubble(parameter: number) {
	// The weight is one at the midpoint and zero at either end.
	return /* Exact arithmetic: quadratic weight. */ 4 * parameter * (1 - parameter);
}

function sampleAt(
	points: Corners<Vec3>,
	edges: ReturnType<typeof createEdges>,
	sag: Vec3,
	columnFraction: number,
	rowFraction: number
): Vec3 {
	const [first, second, third, fourth] = points;
	const base = interpolation(
		interpolation(first, second, columnFraction),
		interpolation(fourth, third, columnFraction),
		rowFraction
	);
	const weights = [
		bubble(columnFraction) * (1 - rowFraction),
		bubble(rowFraction) * columnFraction,
		bubble(columnFraction) * rowFraction,
		bubble(rowFraction) * (1 - columnFraction)
	];
	return edges.reduce(
		(point, { offset }, edgeIndex) =>
			offset ? sum(point, scaled(offset, weights[edgeIndex])) : point,
		sum(base, scaled(sag, bubble(columnFraction) * bubble(rowFraction)))
	);
}

function triangulate(points: readonly Vec3[], stride: number, normal: Vec3): MeshShape {
	const indices: number[] = [];
	function triangle(firstVertex: number, secondVertex: number, thirdVertex: number) {
		const facing = dotProduct(
			crossProduct(
				displacement(points[firstVertex], points[secondVertex]),
				displacement(points[firstVertex], points[thirdVertex])
			),
			normal
		);
		if (!Number.isFinite(facing) || facing <= 0)
			throw new RangeError('Patch sampling requires nondegenerate outward triangles');
		indices.push(firstVertex, secondVertex, thirdVertex);
	}
	for (let row = 0; row < stride - 1; row++) {
		for (let column = 0; column < stride - 1; column++) {
			const lowerLeft = row * stride + column;
			const upperRight = lowerLeft + stride + 1;
			triangle(lowerLeft, lowerLeft + 1, upperRight);
			triangle(lowerLeft, upperRight, lowerLeft + stride);
		}
	}
	return { kind: 'mesh', positions: points.flat(), indices };
}

function createCuffs(
	spec: TensileSailSpec,
	edges: ReturnType<typeof createEdges>,
	sample: (columnFraction: number, rowFraction: number) => Vec3
) {
	const perimeter = [
		(parameter: number) => sample(parameter, parameterStart),
		(parameter: number) => sample(parameterEnd, parameter),
		(parameter: number) => sample(parameterEnd - parameter, parameterEnd),
		(parameter: number) => sample(parameterStart, parameterEnd - parameter)
	];
	const clips = mesh();
	for (const [index, at] of perimeter.entries()) {
		const fraction = clipFraction(edges[index].span);
		const ranges = [
			[parameterStart, fraction],
			[parameterEnd - fraction, parameterEnd]
		];
		if (spec.edgeGrips?.[index])
			ranges.push(
				[midpoint - fraction / halves, midpoint],
				[midpoint, midpoint + fraction / halves]
			);
		for (const [from, to] of ranges) {
			const start = at(from);
			const end = at(to);
			spanM(start, end);
			clips.append(validateMeshTriangles(squareSegment(start, end, defaults.membraneCuffWidthM)));
		}
	}
	return clips;
}

function validateSubdivisions(subdivisions: number, hasEdgeGrips: boolean) {
	const { min, max } = settings.membraneSubdivisions.bounds;
	if (
		!Number.isInteger(subdivisions) ||
		subdivisions < min ||
		subdivisions > max ||
		(hasEdgeGrips && subdivisions % halves !== 0)
	)
		throw new RangeError('Invalid membrane subdivisions');
}

function validateRatios(sagRatio: number, tensionRatio: number) {
	const sag = settings.membraneSagRatio.bounds;
	const tension = settings.membraneTensionRatio.bounds;
	if (
		!Number.isFinite(sagRatio) ||
		sagRatio < sag.min ||
		sagRatio > sag.max ||
		!Number.isFinite(tensionRatio) ||
		tensionRatio <= tension.exclusiveMin ||
		tensionRatio > tension.max
	)
		throw new RangeError('Invalid membrane sag or tension');
}

function collectPatchGrips(
	id: string,
	corners: Corners<ShellGrip>,
	edgeGrips?: Corners<ShellGrip | undefined>
): ShellGrip[] {
	if (corners.length !== cornerCount || (edgeGrips && edgeGrips.length !== cornerCount))
		throw new RangeError('Expected four cyclic corners and at most one grip per edge');
	const grips: ShellGrip[] = [...corners];
	for (const grip of edgeGrips ?? []) if (grip !== undefined) grips.push(grip);
	validateGrips(id, grips, cornerCount);
	return grips;
}

/** Spans a convex four-grip survey. Optional edge grips run from each corner to the next. */
export function createTensileSail(spec: TensileSailSpec): PlaceableObject {
	const {
		id,
		corners,
		edgeGrips,
		subdivisions = defaults.membraneSubdivisions,
		sagRatio = defaults.membraneSagRatio,
		tensionRatio = defaults.membraneTensionRatio
	} = spec;
	const grips = collectPatchGrips(id, corners, edgeGrips);
	validateSubdivisions(subdivisions, grips.length > corners.length);
	validateRatios(sagRatio, tensionRatio);

	const [first, second, third, fourth] = corners;
	const points = [first.position, second.position, third.position, fourth.position] as const;
	const normal = normalOf(points);
	const edges = createEdges(points, normal, edgeGrips);
	const shortest = Math.min(...edges.map(({ span }) => span));
	const sag = scaled(normal, (-shortest * sagRatio) / (1 + tensionRatio));
	const sample = (columnFraction: number, rowFraction: number) =>
		sampleAt(points, edges, sag, columnFraction, rowFraction);
	const stride = subdivisions + 1;
	const grid: Vec3[] = [];
	for (let row = 0; row < stride; row++)
		for (let column = 0; column < stride; column++)
			grid.push(sample(column / subdivisions, row / subdivisions));
	const membrane = mesh();
	membrane.append(triangulate(grid, stride, normal));
	return createMeshObject(
		id,
		{ membrane, 'envelope-clip': createCuffs(spec, edges, sample) },
		grips.map(({ id: name, position }) => ({ name, position, normal }))
	);
}
