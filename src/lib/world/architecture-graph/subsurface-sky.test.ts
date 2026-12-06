import { expect, test } from 'bun:test';
import { readVertexMean } from '../../core/geometry';
import { required } from '../../core/invariant';
import { readBayCells } from '../../domain/address-space';
import { addressSpace, plan } from './example';
import { addressSpaceOp, createOccupiedSite, subsurfaceSiteOp } from './index';

test('U13 sky clearance follows an L-shaped body and leaves its courtyard open', () => {
	const addressed = addressSpaceOp.run(plan, addressSpace);
	if (!addressed.ok) throw new Error(addressed.message);
	const site = addressed.value;
	const arms = [
		[-2.5, -2.5],
		[2.5, -2.5],
		[-2.5, -7.5]
	] as const;
	const occupancy = new Map(
		arms.map(([x, y]) => {
			const column = required(
				site.columns.find(({ corners }) => {
					const [cx, cy] = readVertexMean(corners.map(({ position }) => position));
					return Math.abs(cx - x) < 1e-6 && Math.abs(cy - y) < 1e-6;
				}),
				'column beneath the elevated arm'
			);
			const cell = required(
				readBayCells(site.space, `${column.planCellId}/level/1`)[0],
				'elevated cell'
			);
			return [cell.id, 'overhang'] as const;
		})
	);
	const { structureSite: structure } = createOccupiedSite({ site, occupancy });
	expect(structure.bodies).toHaveLength(1);
	const survey = (y: number) =>
		subsurfaceSiteOp.run(
			{ structure, foundations: [] },
			{
				version: 'subsurface/1',
				address: 'court',
				terrain: { mode: 'flat', datumZ: 0, origin: [0, 0] },
				basements: [
					{ address: 'workshop', bounds: { min: [0.5, y, -3], max: [4.5, y + 2, -0.5] } }
				],
				lightWells: [
					{
						address: 'daylight',
						basement: 'workshop',
						bounds: { min: [1.5, y - 1.5, -3], max: [3.5, y, 0] },
						wallMarginM: 0.2
					}
				]
			}
		);
	expect(survey(-7).value.site.lightWells[0].openingAreaM2).toBeGreaterThan(0);
	expect(() => survey(-2)).toThrow(/obstructed.*sky opening/);
});
