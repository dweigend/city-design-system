import { bounds, measurePolygon } from '../../core/geometry';
import type { AddressCell } from '../../domain/address-space';
import { clipToOutline } from '../../domain/material';
import { readFloorTriangles } from './body-site';
import { bodyDefaults } from '../../../config/house';
import { readSolidPlanInBand, readSolidPlans } from './body-plan';
import type { PlacedBody } from './body-state';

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
	const plans = readSolidPlans(body);
	const toleranceAreaM2 = bodyDefaults.bodyCollisionToleranceM ** 2;
	const cells = sections.flatMap(({ id, floor, extent }) => {
		const occupied = plans.some((plan) => {
			const outline = readSolidPlanInBand(plan, extent.min[2], extent.max[2]);
			return (
				outline.length > 0 &&
				floor.some(
					(triangle) => measurePolygon(clipToOutline(outline, triangle)).area > toleranceAreaM2
				)
			);
		});
		return occupied ? [id] : [];
	});
	return { ...body.module, cells };
}
