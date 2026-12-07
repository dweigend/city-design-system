import { defaults, settings } from '../../../config/module-body';
import {
	interpolation,
	isSegmentIntersection,
	unitVector,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { createMeshObject, mesh, type Mesh } from '../../core/mesh';
import type { Anchor, PlaceableObject } from '../../core/object';
import { encodeKey } from '../../core/ref';
import {
	clipFraction,
	spanM,
	validateGrips,
	validateMeshTriangles,
	type ShellGrip
} from './shell-grips';

export type BandShellSpec = Readonly<{
	id: string;
	grips: readonly ShellGrip[];
	bandCount?: number;
	depthM?: number;
	bandHeightM: number;
	pitchM: number;
}>;

const minimumGrips = /* Exact arithmetic: one bay needs two ends. */ 2;
const planZ = /* Exact arithmetic: project the frontage onto XY. */ 0;
const nextBay = /* Exact arithmetic: first bay beyond the shared endpoint. */ 2;
const firstCourse = /* Exact arithmetic: zero-based course index. */ 0;
const centerOffset = /* Exact arithmetic: zero vertical thickness leaves the center unchanged. */ 0;
const ringVertices = /* Exact arithmetic: four profile vertices per ribbon ring. */ 4;
const xyzStride = /* Exact arithmetic: three coordinates per packed vertex. */ 3;
const topSides = /* Exact arithmetic: left and right top edges of each ribbon segment. */ [0, 1];
/** Default surveyed facade band depth in metres. */
export const bandShellDepthM = defaults.facadeBandDepthM;
const clipGrowthM = defaults.shellClipGrowthM;

function validateFrontage(grips: readonly ShellGrip[]) {
	const points = grips.map(({ position: [east, north] }): Vec2 => [east, north]);
	const bays = points.slice(1).map(([endEast, endNorth], bayIndex) => {
		const [startEast, startNorth] = points[bayIndex];
		const span = spanM([startEast, startNorth, planZ], [endEast, endNorth, planZ]);
		const normal = unitVector([endNorth - startNorth, startEast - endEast, planZ]);
		return { span, normal };
	});
	for (const [bayIndex, start] of points.slice(0, -1).entries()) {
		const end = points[bayIndex + 1];
		const next = points[bayIndex + nextBay];
		if (
			next &&
			(isSegmentIntersection(start, end, next, next) ||
				isSegmentIntersection(end, next, start, start))
		)
			throw new RangeError('Frontage must not retrace a bay');
		for (let otherBayIndex = bayIndex + nextBay; otherBayIndex < bays.length; otherBayIndex++) {
			if (isSegmentIntersection(start, end, points[otherBayIndex], points[otherBayIndex + 1]))
				throw new RangeError('Frontage bays must not intersect');
		}
	}
	return bays;
}

function validateCourses(bandCount: number, bandHeightM: number, pitchM: number) {
	if (
		!Number.isSafeInteger(bandCount) ||
		bandCount < settings.facadeBandCount.bounds.min ||
		bandCount > settings.facadeBandCount.bounds.max ||
		!Number.isFinite(bandHeightM) ||
		bandHeightM <= 0 ||
		!Number.isFinite(pitchM) ||
		pitchM <= bandHeightM + clipGrowthM
	)
		throw new RangeError('Expected positive facade courses with a clear opening between cuffs');
}

function appendValidatedRibbon(
	target: Mesh,
	points: readonly Vec3[],
	widthM: number,
	thicknessM: number
) {
	const built = mesh();
	built.ribbon(points, widthM, thicknessM);
	const shape = validateMeshTriangles(built.shape());
	for (let bayIndex = 0; bayIndex < points.length - 1; bayIndex++) {
		const deltaEast = points[bayIndex + 1][0] - points[bayIndex][0];
		const deltaNorth = points[bayIndex + 1][1] - points[bayIndex][1];
		for (const side of topSides) {
			const startOffset = (bayIndex * ringVertices + side) * xyzStride;
			const endOffset = ((bayIndex + 1) * ringVertices + side) * xyzStride;
			if (
				(shape.positions[endOffset] - shape.positions[startOffset]) * deltaEast +
					(shape.positions[endOffset + 1] - shape.positions[startOffset + 1]) * deltaNorth <=
				0
			)
				throw new RangeError('Shell frontage turns too tightly for its profile width');
		}
	}
	target.append(shape);
}

function cuffPaths(grips: readonly ShellGrip[], bays: readonly { span: number }[]) {
	const fractions = bays.map(({ span }) => clipFraction(span));
	return grips.map(({ position }, gripIndex): readonly Vec3[] => {
		const before =
			gripIndex > 0
				? interpolation(grips[gripIndex - 1].position, position, 1 - fractions[gripIndex - 1])
				: undefined;
		const after =
			gripIndex < bays.length
				? interpolation(position, grips[gripIndex + 1].position, fractions[gripIndex])
				: undefined;
		return [...(before ? [before] : []), position, ...(after ? [after] : [])];
	});
}

function createAnchors(
	grips: readonly ShellGrip[],
	bays: readonly { normal: Vec3 }[],
	bandCount: number,
	atHeight: (point: Vec3, course: number, thickness: number) => Vec3
) {
	const anchors: Anchor[] = [];
	for (const [bayIndex, { normal }] of bays.entries()) {
		const from = grips[bayIndex];
		const to = grips[bayIndex + 1];
		for (let course = firstCourse; course < bandCount; course++) {
			for (const grip of [from, to]) {
				anchors.push({
					name: encodeKey([from.id, to.id, course, grip.id]),
					position: atHeight(grip.position, course, centerOffset),
					normal
				});
			}
		}
	}
	return anchors;
}

/** The grip height is the center of the first course. Fronts face to the right of bay order. */
export function createBandShell({
	id,
	grips,
	bandCount = defaults.facadeBandCount,
	depthM = bandShellDepthM,
	bandHeightM,
	pitchM
}: BandShellSpec): PlaceableObject {
	validateGrips(id, grips, minimumGrips);
	validateCourses(bandCount, bandHeightM, pitchM);

	if (!Number.isFinite(depthM) || depthM <= 0) throw new RangeError('Band depth must be positive');
	const bays = validateFrontage(grips);
	const bands = mesh();
	const clips = mesh();
	const cuffs = cuffPaths(grips, bays);
	const clipWidthM = depthM + clipGrowthM;
	const clipHeightM = bandHeightM + clipGrowthM;
	const atHeight = ([east, north, elevationM]: Vec3, course: number, thickness: number): Vec3 => [
		east,
		north,
		elevationM + course * pitchM + thickness / 2
	];
	for (let course = firstCourse; course < bandCount; course++) {
		appendValidatedRibbon(
			bands,
			grips.map(({ position }) => atHeight(position, course, bandHeightM)),
			depthM,
			bandHeightM
		);
		for (const path of cuffs) {
			appendValidatedRibbon(
				clips,
				path.map((point) => atHeight(point, course, clipHeightM)),
				clipWidthM,
				clipHeightM
			);
		}
	}
	return createMeshObject(
		id,
		{ 'envelope-band': bands, 'envelope-clip': clips },
		createAnchors(grips, bays, bandCount, atHeight)
	);
}
