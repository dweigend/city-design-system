import { defaults } from '../../../config/house-dress';
import {
	crossProduct,
	displacement,
	dotProduct,
	isConvexCounterclockwise,
	isSimpleRing,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import {
	buildSurface,
	readPatchArea,
	type Family,
	type Patch,
	type Rect,
	type SurfaceMesh,
	type SurfaceOptions
} from '../material';
import type { BodyFace } from '../module-body';
import { readDressFaceFrame } from './face-frame';

const { fieldPlaneToleranceM } = defaults;

export type DressField = Readonly<{ areaM2: number; surface: SurfaceMesh }>;
export type DressFieldOptions = Omit<SurfaceOptions, 'level'>;
export type DressFieldPatch = Patch;

function readRectangularHole(loop: readonly Vec2[]): Rect {
	const rectangleCorners = /* Exact arithmetic: four corners in a rectangle. */ 4;
	if (loop.length !== rectangleCorners || !isSimpleRing(loop))
		throw new RangeError('Dress field requires rectangular holes');
	const left = Math.min(...loop.map(([across]) => across));
	const right = Math.max(...loop.map(([across]) => across));
	const bottom = Math.min(...loop.map(([, up]) => up));
	const top = Math.max(...loop.map(([, up]) => up));
	const withinTolerance = (first: number, second: number) =>
		Math.abs(first - second) <= fieldPlaneToleranceM;
	const corners = new Set<number>();
	for (const [across, up] of loop) {
		const onLeft = withinTolerance(across, left);
		const onRight = withinTolerance(across, right);
		const onBottom = withinTolerance(up, bottom);
		const onTop = withinTolerance(up, top);
		if (onLeft === onRight || onBottom === onTop)
			throw new RangeError('Dress field requires rectangular holes aligned with its first edge');
		corners.add(Number(onRight) + Number(onTop) * 2);
	}
	if (corners.size !== rectangleCorners)
		throw new RangeError('Dress field requires rectangular holes');
	return [left, bottom, right, top];
}

export function readBodyDressPatch(
	sourceFace: BodyFace,
	thicknessM: number = /* Exact arithmetic: a flush field has zero depth. */ 0
): DressFieldPatch {
	if (!Number.isFinite(thicknessM) || thicknessM < 0)
		throw new RangeError('Dress field thickness must be finite and nonnegative');
	const { outerM, holesM } = sourceFace;
	const frame = readDressFaceFrame(outerM);
	if (!frame || !isSimpleRing(frame.outline) || !isConvexCounterclockwise(frame.outline))
		throw new RangeError('Dress field requires a convex counter-clockwise outer loop');
	const { origin, across, normal, size, outline } = frame;
	const up = crossProduct(normal, across);
	const project = (point: Vec3): Vec2 => {
		const offset = displacement(origin, point);
		const distanceM = dotProduct(offset, normal);
		if (!Number.isFinite(distanceM) || Math.abs(distanceM) > fieldPlaneToleranceM)
			throw new RangeError('Dress field requires coplanar loops');
		return [dotProduct(offset, across), dotProduct(offset, up)];
	};
	outerM.forEach(project);
	return {
		origin,
		across,
		normal,
		size,
		outline,
		openings: holesM.map((hole) => readRectangularHole(hole.map(project))),
		thickness: thicknessM
	};
}

function validateOpeningBounds(opening: Rect): void {
	const [left, bottom, right, top] = opening;
	const rectangleBounds = /* Exact arithmetic: two bounds per axis. */ 4;
	if (
		opening.length !== rectangleBounds ||
		![left, bottom, right, top].every(Number.isFinite) ||
		!(right > left && top > bottom)
	)
		throw new RangeError(
			'Dress field requires finite rectangular opening bounds with positive area'
		);
}

export function buildDressField(
	patch: DressFieldPatch,
	family: Family,
	options: DressFieldOptions = {}
): DressField {
	patch.openings?.forEach(validateOpeningBounds);
	const areaM2 = readPatchArea(patch);
	return { areaM2, surface: buildSurface(family, patch, { ...options, level: 'near' }) };
}
