import { bodyDefaults } from '../../../config/house';
import { bounds, measurePolygon } from '../../core/geometry';
import type { AddressCell } from '../../domain/address-space';
import { clipToOutline } from '../../domain/material';
import { readFloorTriangles } from './body-site';
import { readBodyBounds, readBodyFootprint, type PlacedBody } from './body-state';

export function readSiteCellSections(cells: readonly AddressCell[]) {
	return cells.flatMap(({ id, faces }) => {
		const extent = bounds(faces.flatMap(({ loop }) => loop));
		const floor = faces.filter(({ normal }) => normal[2] < 0).flatMap(readFloorTriangles);
		return extent ? [{ id, floor, extent }] : [];
	});
}

export function readOccupiedBody(
	body: PlacedBody,
	sections: ReturnType<typeof readSiteCellSections>
) {
	const footprint = readBodyFootprint(body);
	const { min, max } = readBodyBounds(body);
	const toleranceM = bodyDefaults.bodyCollisionToleranceM;
	const cells = sections.flatMap(({ id, floor, extent }) => {
		if (Math.min(max[2], extent.max[2]) - Math.max(min[2], extent.min[2]) <= toleranceM) return [];
		return floor.some(
			(triangle) => measurePolygon(clipToOutline(footprint, triangle)).area > toleranceM ** 2
		)
			? [id]
			: [];
	});
	return { ...body.module, cells };
}
