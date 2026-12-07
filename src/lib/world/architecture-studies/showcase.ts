import type { Op } from '../../core/dataflow';
import { studyVersion } from './study-recipe';
import { carrierShowcases, defaults, type CarrierShowcase } from '../../../config/module-study';
import type { Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { readBayCells, type AddressCell, type CellRef } from '../../domain/address-space';
import type { Site } from './study-site';

const datum = /* Exact arithmetic: grade and the origin of coordinate sums. */ 0;
const planAxes = /* Exact arithmetic: horizontal coordinate indices. */ [0, 1] as const;
const axes = /* Exact arithmetic: XYZ indices. */ [0, 1, 2] as const;

type Crown = NonNullable<CarrierShowcase['crown']>;

/** Plan distance of a point from the origin, or its signed run along the crown axis. */
function crownRun([x, y]: Vec3, [ox, oy]: readonly number[], axis?: Crown['axis']) {
	return axis ? (x - ox) * axis[0] + (y - oy) * axis[1] : Math.hypot(x - ox, y - oy);
}

/** Mean plan position of the corners of the site parcels: the datum on a carrier. */
function readOrigin({ parcels }: Site) {
	const corners = parcels.flatMap(({ corners }) => corners);
	return planAxes.map((axis) =>
		corners.reduce((sum, { position }) => sum + position[axis] / corners.length, 0)
	);
}

/** Keeps a cell whose centre lies at or below the crown surface over the site origin. */
function readCrown(site: Site, crown: Crown) {
	const positions = new Map(site.lattice.nodes.map(({ id, position }) => [id, position]));
	const origin = readOrigin(site);
	return ({ joints }: AddressCell) => {
		const centre: [number, number, number] = [datum, datum, datum];
		for (const joint of joints) {
			const position = required(positions.get(joint), 'showcase joint');
			for (const axis of axes) centre[axis] += position[axis] / joints.length;
		}
		const height = centre[2] - site.lattice.datumZ;
		return height <= crown.peakM - crown.slope * crownRun(centre, origin, crown.axis);
	};
}

/** Tier of a plan column by the distance of its centre from the datum: core, ring or none. */
function readTier(corners: readonly Readonly<{ position: Vec3 }>[]) {
	const [x, y] = corners
		.reduce((sum, { position }) => [sum[0] + position[0], sum[1] + position[1]], [datum, datum])
		.map((value) => value / corners.length);
	const distance = Math.hypot(x, y);
	if (distance <= defaults.showcaseCoreReachM) return 0;
	if (distance <= defaults.showcaseRingReachM) return 1;
}

/** Fills the carrier showcase of the site lattice: a core module and a ring module rising their
 * storeys, or one module of both tiers kept under the crown. */
function carrierShowcase(site: Site, occupancy: Map<CellRef, string>) {
	const showcase = required(carrierShowcases[site.latticeVariant], 'carrier showcase');
	const keep = showcase.crown ? readCrown(site, showcase.crown) : () => true;
	const storeys = [showcase.core, showcase.ring ?? 0];
	for (const { planCellId, corners } of site.columns) {
		const tier = readTier(corners);
		if (tier === undefined) continue;
		for (let level = 0; level < storeys[tier]; level++)
			for (const cell of readBayCells(site.space, `${planCellId}/level/${level}`))
				if (keep(cell)) occupancy.set(cell.id, showcase.crown ? 'm1' : `m${tier + 1}`);
	}
}

/** Keeps the cells of a preset under the crown of the site lattice, if it has one. A carrier
 * showcase already lies under it. */
export function sculptPreset(site: Site, occupancy: Map<CellRef, string>) {
	const crown = carrierShowcases[site.latticeVariant]?.crown;
	if (!crown) return;
	const keep = readCrown(site, crown);
	for (const id of [...occupancy.keys()])
		if (!keep(required(site.space.cell(id), 'preset cell'))) occupancy.delete(id);
}

export const carrierShowcaseOp = {
	id: 'carrier-showcase' as const,
	version: '1',
	ports: { inputs: ['site'], outputs: ['occupancy'] },
	portSpecs: {
		inputs: [{ name: 'site', kind: 'study-site' }],
		outputs: [{ name: 'occupancy', kind: 'occupancy' }]
	},
	run(site, params) {
		if (params?.version !== studyVersion)
			return {
				ok: false,
				code: 'invalid-parameters',
				message: 'Expected versioned showcase parameters'
			};
		const occupancy = new Map<CellRef, string>();
		carrierShowcase(site, occupancy);
		return { ok: true, value: occupancy };
	}
} satisfies Op<Site, Map<CellRef, string>, { version: typeof studyVersion }>;
