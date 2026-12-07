import { houseDressDefaults } from '../../../config/house';
import { convexHull, measurePolygon, type Vec2 } from '../../core/geometry';
import {
	buildRoofCap,
	buildRoofFaces,
	buildRoofRim,
	dressPlaneToleranceM,
	roofRimWidthM,
	type DressLoadItem,
	type HouseDressDefaults,
	type RoofShape
} from '../../domain/house-dress';
import { clipToOutline } from '../../domain/material';
import { readBodyBounds, readBodyFootprint, type PlacedBody } from './body-state';
import type { BodyId, DressSurface, HouseRoofGeometry } from './contract';
import { readCutFace } from './cut-profile';
import { readRoofLoad } from './dress-loads';

export type RoofDecision = Readonly<{
	id: string;
	body: BodyId;
	face: string;
	shape: RoofShape;
	slot: string;
	footprint: readonly Vec2[];
	elevationM: number;
	riseM: number;
}>;

export function readExposedRoof(body: PlacedBody, bodies: readonly PlacedBody[]) {
	const patch = readCutFace(body, 'top');
	if (!patch || patch.holes?.length || Math.abs(1 - patch.normal[2]) > dressPlaneToleranceM) return;
	const elevationM = patch.inset[0][2];
	const footprint = convexHull(patch.inset.map(([east, north]) => [east, north]));
	const blocked = bodies.some(
		(other) =>
			other !== body &&
			readBodyBounds(other).max[2] > elevationM + dressPlaneToleranceM &&
			measurePolygon(clipToOutline(footprint, readBodyFootprint(other))).area >
				dressPlaneToleranceM ** 2
	);
	if (!blocked) return { face: patch.id, footprint, elevationM };
}

export function readRoofDecision(
	body: PlacedBody,
	exposed: NonNullable<ReturnType<typeof readExposedRoof>>,
	style: HouseDressDefaults,
	shape: RoofShape,
	storyHeightM: number,
	id: string
): RoofDecision {
	return {
		...exposed,
		id: `${id}/${body.id}`,
		body: body.id,
		shape,
		slot: style.slots.roof[0] ?? 'roof',
		riseM: storyHeightM * (style.roof.riseRatio || houseDressDefaults.explicitRoofRiseRatio)
	};
}

export function readRoofShape(shape: string | undefined): RoofShape | undefined {
	if (shape === 'flat' || shape === 'wedge' || shape === 'cone' || shape === 'dome') return shape;
}

export function buildBodyRoof(roof: RoofDecision, style: HouseDressDefaults) {
	const { id, body, slot, footprint, elevationM, riseM, shape, face } = roof;
	const roofs: HouseRoofGeometry[] = [];
	const rims: DressSurface[] = [];
	const loads: DressLoadItem[] = [];
	if (shape !== 'flat') {
		const surface = {
			id,
			body,
			slot,
			shape,
			faces: buildRoofFaces(shape, footprint, elevationM, riseM)
		};
		roofs.push(surface);
		loads.push(readRoofLoad(surface, `${body}/${face}`, houseDressDefaults.roofSkinLoadKNPerM2));
	} else if (style.parts.rims && measurePolygon(footprint).area > roofRimWidthM ** 2) {
		rims.push(
			...footprint.map((_, side) => ({
				id: `rim/${body}/${side}`,
				body,
				slot: 'rim',
				faces: buildRoofRim(footprint, side, elevationM)
			}))
		);
	}
	return { roofs, rims, loads };
}

export function buildPlantedCap(roof: RoofDecision, id: string): DressSurface {
	return {
		id,
		body: roof.body,
		slot: 'planter',
		faces: buildRoofCap(roof.footprint, roof.elevationM, roof.riseM)
	};
}
